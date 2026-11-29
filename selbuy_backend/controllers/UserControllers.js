const bcrypt = require("bcryptjs");
const supabase = require("../config/supabase");
const { validateUserData } = require("../models/User");
const { sendBrevoEmail } = require("../services/brevoService");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const { randomBytes, createHash } = require("crypto");
const { normalizeEmail, passwordProblem, normalizePhone } = require("../validators/common");

/* Email verification is link-only. The link carries a long random token; only its
   SHA-256 hash is stored (in verification_code), so a database leak cannot verify accounts. */
const VERIFY_LINK_HOURS = 24;
const hashVerifyToken = (token) => createHash("sha256").update(String(token)).digest("hex");
const newVerificationToken = () => {
  const token = randomBytes(32).toString("hex");
  return {
    token,
    hash: hashVerifyToken(token),
    expires: new Date(Date.now() + VERIFY_LINK_HOURS * 60 * 60 * 1000).toISOString(),
  };
};

const isMissingSellerType = (error) =>
  ["42703", "PGRST204"].includes(error?.code) &&
  /seller_type/i.test(error?.message || "");
const isMissingColumn = (error, column) =>
  ["42703", "PGRST204"].includes(error?.code) &&
  new RegExp(`\\b${column}\\b`, "i").test(error?.message || "");

/* =====================================================
   CREATE USER
   ===================================================== */
const createUser = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const requestedRole = req.body?.role || "buyer";
    if (!["buyer", "seller"].includes(requestedRole)) {
      return res.status(400).json({ success: false, message: "Public registration is limited to buyer and seller accounts" });
    }
    const role = requestedRole;
    const { data: siteConfigRow, error: siteConfigError } = await supabase
      .from("platform_settings")
      .select("value")
      .eq("key", "site_config")
      .maybeSingle();
    if (siteConfigError) {
      console.error("Registration settings lookup failed:", siteConfigError.message);
      return res.status(503).json({ success: false, message: "Registration settings are temporarily unavailable. Please try again." });
    }
    const registrationKey = role === "seller" ? "allowSellerRegistration" : "allowBuyerRegistration";
    if (siteConfigRow?.value?.general?.[registrationKey] === false) {
      return res.status(403).json({ success: false, message: `${role === "seller" ? "Seller" : "Buyer"} registration is currently disabled` });
    }
    const sellerType = role === "seller" ? req.body?.seller_type : null;
    if (role === "seller" && !["individual", "business"].includes(sellerType)) {
      return res.status(400).json({
        success: false,
        message: "Seller accounts must select an individual or business seller type",
      });
    }

    const validation = validateUserData({ name, email, password, role });
    const cleanEmail = normalizeEmail(email);
    const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
    if (!cleanEmail) validation.errors.email = "Enter a valid email address";
    if (cleanName.length < 2 || cleanName.length > 100 || !/^[\p{L}][\p{L} .'-]*$/u.test(cleanName)) {
      validation.errors.name = "Name must be 2-100 letters (spaces, . ' - allowed)";
    }
    const pwProblem = passwordProblem(password);
    if (pwProblem) validation.errors.password = pwProblem;
    if (Object.keys(validation.errors).length) {
      return res.status(400).json({
        success: false,
        message: Object.values(validation.errors)[0] || "Validation failed",
        errors: validation.errors,
      });
    }

    const { data: existingUser, error: existingError } = await supabase
      .from("users")
      .select("id, email, email_verified")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (existingError) {
      return res
        .status(500)
        .json({ success: false, message: existingError.message });
    }

    if (existingUser && existingUser.email_verified) {
      return res
        .status(409)
        .json({ success: false, message: "Email already exists" });
    }

    const { token: verificationToken, hash: verificationCode, expires: verificationExpires } = newVerificationToken();

    const hashedPassword = await bcrypt.hash(password, 10);

    /* The email was registered before but never verified (for example the verification
       email failed). Let the person sign up again: refresh the details and send a new link. */
    if (existingUser) {
      const refresh = {
        name: cleanName,
        password: hashedPassword,
        role,
        seller_type: sellerType,
        status: "inactive",
        email_verified: false,
        verification_code: verificationCode,
        verification_expires: verificationExpires,
      };
      let { data: updated, error: updateError } = await supabase
        .from("users")
        .update(refresh)
        .eq("id", existingUser.id)
        .select("id, name, email, role, status, created_at")
        .single();
      if (isMissingSellerType(updateError) && role !== "seller") {
        delete refresh.seller_type;
        ({ data: updated, error: updateError } = await supabase
          .from("users")
          .update(refresh)
          .eq("id", existingUser.id)
          .select("id, name, email, role, status, created_at")
          .single());
      }
      if (updateError) {
        return res.status(500).json({ success: false, message: updateError.message });
      }
      const resent = await sendVerificationEmail(updated.email, verificationToken);
      return res.status(201).json({
        success: true,
        emailSent: resent,
        message: resent
          ? "This email was registered but not verified. A new verification link has been sent."
          : "Account updated, but the verification email could not be sent. Check Brevo settings and use Resend link.",
        data: { id: updated.id, name: updated.name, email: updated.email, role: updated.role },
      });
    }

    let { data, error } = await supabase
      .from("users")
      .insert([
        {
          name: cleanName,
          email: cleanEmail,
          password: hashedPassword,
          role,
          seller_type: sellerType,
          status: "inactive",
          email_verified: false,
          verification_code: verificationCode,
          verification_expires: verificationExpires,
        },
      ])
      .select("id, name, email, role, seller_type, status, created_at")
      .single();

    if (isMissingSellerType(error)) {
      if (role === "seller") {
        return res.status(503).json({
          success: false,
          message: "Seller registration is unavailable because public.users.seller_type is missing. In Supabase SQL Editor, run backend/migrations/004_marketplace_checkout_and_seller_types.sql, or run backend/migrations/006_repair_missing_seller_type.sql for this column repair.",
        });
      }
      ({ data, error } = await supabase
        .from("users")
        .insert([
          {
            name: cleanName,
            email: cleanEmail,
            password: hashedPassword,
            role,
            status: "inactive",
            email_verified: false,
            verification_code: verificationCode,
            verification_expires: verificationExpires,
          },
        ])
        .select("id, name, email, role, status, created_at")
        .single());
      if (data) data.seller_type = null;
    }

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    const emailSent = await sendVerificationEmail(data.email, verificationToken);
    return res.status(201).json({
      success: true,
      emailSent,
      message: emailSent
        ? "Account created. A verification link has been sent to your email."
        : "Account created, but the verification email could not be sent. Check Brevo settings and use Resend link.",
      data: {
        id: data.id,
        name: data.name,
        email: data.email,
        role: data.role,
      },
    });
  } catch (error) {
    console.error("Create User Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

const getOwnProfile = async (req, res) => {
  try {
    let { data, error } = await supabase
      .from("users")
      .select("id, name, email, phone, role, status, permissions, created_at, updated_at, address, payment_preferences, avatar_url")
      .eq("id", req.user.id)
      .single();
    if (isMissingColumn(error, "phone")) {
      ({ data, error } = await supabase
        .from("users")
        .select("id, name, email, role, status, permissions, created_at, updated_at, address, payment_preferences, avatar_url")
        .eq("id", req.user.id)
        .single());
      if (data) data.phone = "";
    }
    if (error) {
      if (["42703", "PGRST204"].includes(error.code)) {
        return res.status(503).json({ success: false, message: "Apply migrations 004_marketplace_checkout_and_seller_types.sql and 007_buyer_profile_and_site_theme.sql in order before using saved address and payment settings." });
      }
      throw error;
    }
    if (data) data.avatar_url = await signedAvatarUrl(data.avatar_url);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Profile lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load profile" });
  }
};

const updateOwnProfile = async (req, res) => {
  try {
    const { name, email, phone, address, payment_preferences: paymentPreferences } = req.body || {};
    const updates = {};
    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 120) {
        return res.status(400).json({ success: false, message: "Name must be between 2 and 120 characters" });
      }
      updates.name = name.trim();
    }
    if (email !== undefined) {
      // The email is the login and the OTP address: changing it without re-verification would let
      // anyone with a stolen session move the account. Accept only the unchanged value.
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail || cleanEmail !== String(req.user.email || "").toLowerCase()) {
        return res.status(400).json({ success: false, message: "Email address cannot be changed from the profile" });
      }
    }
    if (phone !== undefined) {
      if (typeof phone !== "string" || phone.trim().length > 32) {
        return res.status(400).json({ success: false, message: "Phone number must be 32 characters or fewer" });
      }
      const trimmedPhone = phone.trim();
      // Same rule as checkout: this number is shared with buyers/sellers after an order is confirmed.
      const validPhone = trimmedPhone ? normalizePhone(trimmedPhone) : null;
      if (trimmedPhone && !validPhone) {
        return res.status(400).json({ success: false, message: "Enter a valid phone number, e.g. 03001234567 or +923001234567" });
      }
      updates.phone = validPhone || null;
    }
    if (address !== undefined) {
      if (typeof address !== "string" || address.trim().length > 500) {
        return res.status(400).json({ success: false, message: "Address must be 500 characters or fewer" });
      }
      updates.address = address.trim();
    }
    if (paymentPreferences !== undefined) {
      if (
        !paymentPreferences || typeof paymentPreferences !== "object" || Array.isArray(paymentPreferences) ||
        !["cod", "bank_transfer"].includes(paymentPreferences.method) ||
        (paymentPreferences.currency !== undefined && paymentPreferences.currency !== "PKR")
      ) {
        return res.status(400).json({ success: false, message: "Payment settings must use COD or bank transfer and PKR currency" });
      }
      updates.payment_preferences = { method: paymentPreferences.method, currency: "PKR" };
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: "No profile fields provided" });
    }
    updates.updated_at = new Date().toISOString();
    let { data, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", req.user.id)
      .select("id, name, email, phone, role, status, permissions, created_at, updated_at, address, payment_preferences, avatar_url")
      .single();
    if (isMissingColumn(error, "phone")) {
      if (Object.prototype.hasOwnProperty.call(updates, "phone")) {
        return res.status(409).json({ success: false, message: "Apply migration 012_user_phone.sql before saving a phone number." });
      }
      ({ data, error } = await supabase
        .from("users")
        .update(updates)
        .eq("id", req.user.id)
        .select("id, name, email, role, status, permissions, created_at, updated_at, address, payment_preferences, avatar_url")
        .single());
      if (data) data.phone = "";
    }
    if (error?.code === "23505") {
      return res.status(409).json({ success: false, message: "Email is already in use" });
    }
    if (error && ["42703", "PGRST204"].includes(error.code)) {
      return res.status(503).json({ success: false, message: "Apply migrations 004_marketplace_checkout_and_seller_types.sql and 007_buyer_profile_and_site_theme.sql in order before saving address and payment settings." });
    }
    if (error) throw error;
    if (data) data.avatar_url = await signedAvatarUrl(data.avatar_url);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Profile update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update profile" });
  }
};

async function getUserAnalytics() {
  const pageSize = 1000;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("users")
      .select("role, status")
      .order("created_at", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  const roleCounts = {};
  const statusCounts = {};
  for (const row of rows) {
    const role = String(row.role || "").trim();
    const status = String(row.status || "").trim();
    if (role) roleCounts[role] = (roleCounts[role] || 0) + 1;
    if (status) statusCounts[status] = (statusCounts[status] || 0) + 1;
  }

  return {
    totalUsers: rows.length,
    buyers: roleCounts.buyer || 0,
    sellers: roleCounts.seller || 0,
    administrators: roleCounts.admin || 0,
    activeUsers: statusCounts.active || 0,
    blockedUsers: statusCounts.blocked || 0,
    roleCounts,
    statusCounts,
    roles: Object.keys(roleCounts).sort((a, b) => a.localeCompare(b)),
    statuses: Object.keys(statusCounts).sort((a, b) => a.localeCompare(b)),
  };
}

/* =====================================================
   GET ALL USERS
   ===================================================== */
const getUsers = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const from = (page - 1) * limit;
    const role = String(req.query.role || "").trim().slice(0, 80);
    const status = String(req.query.status || "").trim().slice(0, 80);
    const search = String(req.query.search || "").trim().slice(0, 100).replace(/[,%()]/g, "");
    const loadUsers = (includeSellerType) => {
      let query = supabase
        .from("users")
        .select(`id, name, email, role, ${includeSellerType ? "seller_type, " : ""}status, created_at, updated_at`, { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, from + limit - 1);
      if (role) query = query.eq("role", role);
      if (status) query = query.eq("status", status);
      if (search) query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
      return query;
    };
    let { data, error, count } = await loadUsers(true);
    if (isMissingSellerType(error)) {
      ({ data, error, count } = await loadUsers(false));
      if (data) data = data.map((user) => ({ ...user, seller_type: null }));
    }
    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    const analytics = await getUserAnalytics();
    return res.status(200).json({
      success: true,
      count: count || 0,
      data: data || [],
      totalPages: Math.max(1, Math.ceil((count || 0) / limit)),
      analytics,
    });
  } catch (error) {
    console.error("Get Users Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   GET SINGLE USER
   ===================================================== */
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    let { data, error } = await supabase
      .from("users")
      .select("id, name, email, role, seller_type, status, created_at, updated_at")
      .eq("id", id)
      .single();

    if (isMissingSellerType(error)) {
      ({ data, error } = await supabase
        .from("users")
        .select("id, name, email, role, status, created_at, updated_at")
        .eq("id", id)
        .single());
      if (data) data.seller_type = null;
    }

    if (error) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get User Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   UPDATE USER
   ===================================================== */
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, password, role, status, seller_type } = req.body;
    const allowedRoles = ["admin", "buyer", "seller", "staff"];
    const allowedStatuses = ["active", "inactive", "blocked", "suspended"];

    const updateData = {};
    const isAdminActor = String(req.user?.role || "").toLowerCase() === "admin";
    if (!isAdminActor && (role !== undefined || seller_type !== undefined)) {
      return res.status(403).json({ success: false, message: "Only administrators can change account roles or seller types" });
    }
    if (id === req.user.id && (role !== undefined || status !== undefined)) {
      return res.status(400).json({ success: false, message: "You cannot change your own role or account status" });
    }

    let existingUser = null;
    let sellerTypeColumnAvailable = true;
    if (role !== undefined || status !== undefined || seller_type !== undefined) {
      let { data, error } = await supabase
        .from("users")
        .select("id, role, seller_type")
        .eq("id", id)
        .maybeSingle();
      if (isMissingSellerType(error)) {
        sellerTypeColumnAvailable = false;
        ({ data, error } = await supabase
          .from("users")
          .select("id, role")
          .eq("id", id)
          .maybeSingle());
        if (data) data.seller_type = null;
      }
      if (error) throw error;
      if (!data) return res.status(404).json({ success: false, message: "User not found" });
      existingUser = data;
      if (existingUser.role === "admin") {
        return res.status(403).json({ success: false, message: "Administrator accounts cannot be reassigned" });
      }
      if (role === "admin") {
        return res.status(400).json({ success: false, message: "Administrator role cannot be assigned through user management" });
      }
      if (!sellerTypeColumnAvailable && seller_type !== undefined) {
        return res.status(409).json({
          success: false,
          message: "Seller type needs its database column before it can be changed. Apply the additive marketplace migration first.",
        });
      }
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ success: false, message: "A valid name is required" });
      }
      updateData.name = name.trim();
    }
    if (email !== undefined) {
      if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ success: false, message: "A valid email is required" });
      }
      updateData.email = email.toLowerCase().trim();
    }
    if (role !== undefined) {
      if (!allowedRoles.includes(role)) {
        return res.status(400).json({ success: false, message: "Invalid role" });
      }
      updateData.role = role;
    }
    if (seller_type !== undefined) {
      if (seller_type !== null && !["individual", "business"].includes(seller_type)) {
        return res.status(400).json({ success: false, message: "Invalid seller type" });
      }
    }
    const resultingRole = role === undefined ? existingUser?.role : role;
    if (resultingRole === "seller" && sellerTypeColumnAvailable) {
      const resultingSellerType = seller_type === undefined ? existingUser?.seller_type : seller_type;
      if (!["individual", "business"].includes(resultingSellerType)) {
        return res.status(400).json({ success: false, message: "Seller accounts must have an individual or business seller type" });
      }
      if (role !== undefined || seller_type !== undefined) updateData.seller_type = resultingSellerType;
    } else if (sellerTypeColumnAvailable && (role !== undefined || seller_type !== undefined)) {
      updateData.seller_type = null;
    }
    if (status !== undefined) {
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ success: false, message: "Invalid status" });
      }
      updateData.status = status;
    }

    if (password) {
      if (typeof password !== "string" || password.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password must be at least 8 characters",
        });
      }
      updateData.password = await bcrypt.hash(password, 10);
    }

    updateData.updated_at = new Date().toISOString();
    if (Object.keys(updateData).length === 1) {
      return res.status(400).json({ success: false, message: "No valid user fields provided" });
    }

    let { data, error } = await supabase
      .from("users")
      .update(updateData)
      .eq("id", id)
      .select("id, name, email, role, seller_type, status, created_at, updated_at")
      .single();

    if (isMissingSellerType(error) && !Object.prototype.hasOwnProperty.call(updateData, "seller_type")) {
      ({ data, error } = await supabase
        .from("users")
        .update(updateData)
        .eq("id", id)
        .select("id, name, email, role, status, created_at, updated_at")
        .single());
      if (data) data.seller_type = null;
    }

    if (error?.code === "23505") {
      return res.status(409).json({ success: false, message: "Email is already in use" });
    }
    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      message: "User updated successfully",
      data,
    });
  } catch (error) {
    console.error("Update User Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   VERIFY EMAIL
   ===================================================== */
const verifyEmail = async (req, res) => {
  try {
    const { email, token } = req.body;

    const normalizedEmail = normalizeEmail(email);
    const cleanToken = String(token ?? "").trim().toLowerCase();
    if (!normalizedEmail || !/^[a-f0-9]{64}$/.test(cleanToken)) {
      return res.status(400).json({
        success: false,
        message: "This verification link is invalid. Please request a new one.",
      });
    }

    const { data: user, error } = await supabase
      .from("users")
      .select(
        "id, email, verification_code, verification_expires, email_verified, status"
      )
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    if (user.email_verified) {
      return res
        .status(400)
        .json({ success: false, message: "Email is already verified" });
    }

    if (!user.verification_code || String(user.verification_code) !== hashVerifyToken(cleanToken)) {
      return res.status(400).json({
        success: false,
        message: "This verification link is invalid or has already been used. Please request a new one.",
      });
    }

    if (
      !user.verification_expires ||
      new Date(user.verification_expires) < new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: "This verification link has expired. Please request a new one.",
        expired: true,
      });
    }

    const { data, error: updateError } = await supabase
      .from("users")
      .update({
        email_verified: true,
        verification_code: null,
        verification_expires: null,
        status: "active",
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("id, name, email, role, status, email_verified")
      .single();

    if (updateError) {
      return res
        .status(500)
        .json({ success: false, message: updateError.message });
    }

    return res.status(200).json({
      success: true,
      message: "Email verified successfully",
      data,
    });
  } catch (error) {
    console.error("Verify Email Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   RESEND VERIFICATION CODE
   ===================================================== */
const resendVerificationCode = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res
        .status(400)
        .json({ success: false, message: "Email is required" });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const { data: user, error } = await supabase
      .from("users")
      .select("id, email, email_verified")
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    if (user.email_verified) {
      return res
        .status(400)
        .json({ success: false, message: "Email is already verified" });
    }

    const { token: verificationToken, hash: verificationCode, expires: verificationExpires } = newVerificationToken();

    const { error: updateError } = await supabase
      .from("users")
      .update({
        verification_code: verificationCode,
        verification_expires: verificationExpires,
      })
      .eq("id", user.id);

    if (updateError) {
      return res
        .status(500)
        .json({ success: false, message: updateError.message });
    }

    const emailSent = await sendVerificationEmail(normalizedEmail, verificationToken);

    if (!emailSent) {
      return res.status(500).json({
        success: false,
        message: "Verification email could not be sent",
      });
    }

    return res.status(200).json({
      success: true,
      message: "A new verification link has been sent to your email",
    });
  } catch (error) {
    console.error("Resend Verification Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   DELETE USER
   ===================================================== */
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (id === req.user.id) {
      return res.status(400).json({ success: false, message: "You cannot delete your own account" });
    }

    const { data: target, error: lookupError } = await supabase
      .from("users")
      .select("id, role")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    if (target.role === "admin") {
      return res.status(403).json({ success: false, message: "Administrator accounts cannot be deleted" });
    }

    const { error } = await supabase.from("users").delete().eq("id", id);

    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    return res
      .status(200)
      .json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    console.error("Delete User Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   LOGIN USER
   ===================================================== */
const loginUser = async (req, res) => {
  try {
    const { password } = req.body || {};
    const email = normalizeEmail(req.body?.email);

    if (!email || typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email and your password",
      });
    }

    let { data: user, error } = await supabase
      .from("users")
      .select("id, name, email, password, role, seller_type, status, permissions")
      .eq("email", email)
      .maybeSingle();

    if (isMissingSellerType(error)) {
      ({ data: user, error } = await supabase
        .from("users")
        .select("id, name, email, password, role, status, permissions")
        .eq("email", email)
        .maybeSingle());
      if (user) user.seller_type = null;
    }

    if (error) {
      return res
        .status(500)
        .json({ success: false, message: error.message });
    }

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid email or password" });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid email or password" });
    }

    // Only someone who knows the password learns why the account cannot sign in.
    if (user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: user.status === "inactive"
          ? "Please verify your email first using the link we sent you. You can request a new link if it has expired."
          : `Your account is ${user.status}. Contact support for help.`,
        needsVerification: user.status === "inactive",
      });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const userData = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      seller_type: user.seller_type,
      status: user.status,
      permissions: user.permissions || {},
      token,
    };

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: userData,
      user: userData, // ← both keys for compatibility
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/* =====================================================
   SEND VERIFICATION EMAIL
   ===================================================== */
const sendVerificationEmail = async (email, token) => {
  const apiKey = String(process.env.BREVO_API_KEY || "").trim();
  const senderEmail = String(process.env.BREVO_SENDER_EMAIL || "").trim();
  if (!apiKey || !senderEmail) {
    console.error("Brevo email delivery is not configured (API key or sender missing).");
    return false;
  }
  const safeToken = String(token).replace(/[^a-f0-9]/gi, "");
  const frontendBase = String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
  const verifyLink = `${frontendBase}/verify-email?email=${encodeURIComponent(email)}&token=${safeToken}`;
  const result = await sendBrevoEmail({
    to: email,
    subject: "Verify your Selbuy account",
    text: `Welcome to Selbuy! Verify your email by opening this link (valid for ${VERIFY_LINK_HOURS} hours): ${verifyLink}`,
    html: `
      <div style="margin:0;padding:32px;background:#eef4ff;font-family:Arial,sans-serif;color:#172033">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:20px;border:1px solid #dbe7ff;overflow:hidden">
          <div style="padding:24px;text-align:center;background:linear-gradient(135deg,#0b57be,#082f72);color:#ffffff">
            <div style="font-size:26px;font-weight:800;letter-spacing:-1px">Selbuy</div>
            <div style="margin-top:6px;font-size:13px;opacity:.85">Account verification</div>
          </div>
          <div style="padding:32px;text-align:center">
            <h1 style="margin:0 0 10px;font-size:22px">Verify your email address</h1>
            <p style="margin:0 0 24px;font-size:14px;line-height:22px;color:#64748b">
              Click the button below to complete your Selbuy account setup.
            </p>
            <a href="${verifyLink}" style="display:inline-block;padding:14px 32px;border-radius:12px;background:#1d63e9;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">Verify email</a>
            <p style="margin:24px 0 6px;font-size:12px;color:#94a3b8">This link expires in ${VERIFY_LINK_HOURS} hours and can be used only once.</p>
            <p style="margin:0;font-size:12px;color:#94a3b8">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all;color:#1d63e9">${verifyLink}</span></p>
            <p style="margin:16px 0 0;font-size:12px;color:#94a3b8">If you did not create a Selbuy account, you can ignore this email.</p>
          </div>
        </div>
      </div>
    `,
  });
  if (!result.success) {
    console.error("Brevo verification email failed", {
      status: result.status,
      details: String(result.error || "request failed").slice(0, 500),
    });
  }
  return result.success;
};
const BUCKET = process.env.BUCKET_NAME || "profiles";
const AVATAR_LINK_SECONDS = 24 * 60 * 60; // signed links stay valid for 24 hours

/**
 * Profile pictures live in a PRIVATE storage bucket, so a plain public URL does not load.
 * The database keeps a stable reference (an old public URL or a bare path); every response
 * turns it into a signed, time-limited link the browser can display.
 */
function avatarStoragePath(stored) {
  if (!stored || typeof stored !== "string") return null;
  const value = stored.split("?")[0];
  const marker = value.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/);
  if (marker) return marker[1] === BUCKET ? decodeURIComponent(marker[2]) : null;
  if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return null;
  return value.replace(/^\/+/, "");
}

async function signedAvatarUrl(stored) {
  const path = avatarStoragePath(stored);
  if (!path) return stored || null; // an external URL (or nothing): return as it is
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, AVATAR_LINK_SECONDS);
  if (error || !data?.signedUrl) {
    console.warn("Profile image link could not be signed:", error?.message || "no URL");
    return null;
  }
  return data.signedUrl;
}

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, PNG and WebP images are allowed"), false);
    }
  },
});

const uploadProfileImage = upload.single("image");

/* ====================== GET PROFILE IMAGE ====================== */
const getProfileImage = async (req, res) => {
  try {
    const userId = req.user.id;

    const { data, error } = await supabase
      .from("users")
      .select("avatar_url")
      .eq("id", userId)
      .single();

    if (error || !data?.avatar_url) {
      return res.json({ success: true, image: null });
    }

    return res.json({ success: true, image: await signedAvatarUrl(data.avatar_url) });
  } catch (error) {
    console.error("Get Profile Image Error:", error);
    res.status(500).json({ success: false, message: "Failed to get profile image" });
  }
};

/* ====================== UPDATE PROFILE IMAGE ====================== */
const updateProfileImage = async (req, res) => {
  try {
    const userId = req.user.id;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    const file = req.file;
    // Take the extension from the checked MIME type, not the user's file name.
    const ext = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp" }[file.mimetype];
    if (!ext) {
      return res.status(400).json({ success: false, message: "Only JPG, PNG and WebP images are allowed" });
    }
    const filePath = `${userId}/avatar.${ext}`;

    const oldFiles = [
      `${userId}/avatar.jpg`,
      `${userId}/avatar.jpeg`,
      `${userId}/avatar.png`,
      `${userId}/avatar.webp`,
    ];
    await supabase.storage.from(BUCKET).remove(oldFiles);

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("Upload Error:", uploadError);
      return res.status(500).json({ success: false, message: "Failed to upload profile picture" });
    }

    // Store the storage path (with a version so browsers never show an old cached picture);
    // responses turn it into a signed link.
    const storedPath = `${filePath}?v=${Date.now()}`;
    const { error: dbError } = await supabase
      .from("users")
      .update({ avatar_url: storedPath })
      .eq("id", userId);

    if (dbError) {
      console.error("DB Update Error:", dbError);
      return res.status(500).json({ success: false, message: "Failed to update profile" });
    }

    const image = await signedAvatarUrl(storedPath);
    res.json({
      success: true,
      message: "Profile picture updated successfully",
      image,
    });
  } catch (error) {
    console.error("Update Profile Image Error:", error);
    res.status(500).json({ success: false, message: "Failed to upload profile picture" });
  }
};

/* ====================== DELETE PROFILE IMAGE ====================== */
const deleteProfileImage = async (req, res) => {
  try {
    const userId = req.user.id;

    const filesToDelete = [
      `${userId}/avatar.jpg`,
      `${userId}/avatar.jpeg`,
      `${userId}/avatar.png`,
      `${userId}/avatar.webp`,
    ];

    await supabase.storage.from(BUCKET).remove(filesToDelete);

    await supabase
      .from("users")
      .update({ avatar_url: null })
      .eq("id", userId);

    res.json({ success: true, message: "Profile picture removed successfully" });
  } catch (error) {
    console.error("Delete Profile Image Error:", error);
    res.status(500).json({ success: false, message: "Failed to remove profile picture" });
  }
};

/* =====================================================
   CHANGE PASSWORD (bcrypt compatible)
   ===================================================== */
const changePassword = async (req, res) => {
  try {
    const userId = req.user?.id;
    const { currentPassword, newPassword } = req.body || {};

    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "Not authenticated" });
    }
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current and new password are required",
      });
    }

    const { data: user, error } = await supabase
      .from("users")
      .select("id, password")
      .eq("id", userId)
      .maybeSingle();

    if (error || !user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // ✅ bcrypt compare
    // Compare exactly what was typed (passwords were hashed untrimmed at signup).
    const match =
      (await bcrypt.compare(String(currentPassword), user.password)) ||
      (await bcrypt.compare(String(currentPassword).trim(), user.password));
    if (!match) {
      return res
        .status(400)
        .json({ success: false, message: "Current password is incorrect" });
    }

    const problem = passwordProblem(newPassword);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }
    if (await bcrypt.compare(newPassword, user.password)) {
      return res.status(400).json({ success: false, message: "New password must be different from the current one" });
    }

    const hashed = await bcrypt.hash(newPassword, 10);

    const { error: updErr } = await supabase
      .from("users")
      .update({ password: hashed })
      .eq("id", userId);

    if (updErr) throw updErr;

    return res.json({ success: true, message: "Password updated" });
  } catch (err) {
    console.error("changePassword:", err);
    return res.status(500).json({ success: false, message: "Unable to update password" });
  }
};

/* =====================================================
   FORGOT / RESET PASSWORD (email link with a one-time token)
   ===================================================== */
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const GENERIC_RESET_REPLY = {
  success: true,
  message: "If an account exists for this email, a password reset link has been sent.",
};

const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) return res.status(400).json({ success: false, message: "Enter a valid email address" });

    const { data: user, error } = await supabase
      .from("users")
      .select("id, email, name, status")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;
    // Same answer whether or not the account exists (no email probing).
    if (!user || user.status === "blocked") return res.json(GENERIC_RESET_REPLY);

    const token = randomBytes(32).toString("hex");
    const { error: saveError } = await supabase
      .from("users")
      .update({
        password_reset_token_hash: hashToken(token),
        password_reset_expires: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      })
      .eq("id", user.id);
    if (saveError) {
      if (["42703", "PGRST204"].includes(saveError.code)) {
        return res.status(503).json({ success: false, message: "Run migration 015_validation_and_password_reset.sql to enable password reset." });
      }
      throw saveError;
    }

    const base = String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
    const link = `${base}/reset-password?token=${token}&email=${encodeURIComponent(user.email)}`;
    const sent = await sendBrevoEmail({
      to: user.email,
      subject: "Reset your Selbuy password",
      html: `<p>Hi ${String(user.name || "").replace(/[<>&]/g, "")},</p>
        <p>We received a request to reset your Selbuy password. This link works for 30 minutes and only once:</p>
        <p><a href="${link}" style="background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset password</a></p>
        <p>If you did not ask for this, you can ignore this email; your password stays the same.</p>`,
      text: `Reset your Selbuy password (valid 30 minutes): ${link}`,
    });
    if (sent && sent.success === false) console.error("Password reset email failed:", sent.error);
    return res.json(GENERIC_RESET_REPLY);
  } catch (err) {
    console.error("forgotPassword:", err.message);
    return res.status(500).json({ success: false, message: "Unable to process the request right now" });
  }
};

const resetPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const { password } = req.body || {};
    if (!email || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ success: false, message: "This reset link is invalid. Request a new one." });
    }
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const { data: user, error } = await supabase
      .from("users")
      .select("id, status, password_reset_token_hash, password_reset_expires")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;
    const valid =
      user &&
      user.password_reset_token_hash &&
      user.password_reset_token_hash === hashToken(token) &&
      user.password_reset_expires &&
      new Date(user.password_reset_expires) > new Date();
    if (!valid) {
      return res.status(400).json({ success: false, message: "This reset link is invalid or has expired. Request a new one." });
    }

    const updates = {
      password: await bcrypt.hash(password, 10),
      password_reset_token_hash: null,
      password_reset_expires: null,
      updated_at: new Date().toISOString(),
    };
    // Opening the emailed link proves the user owns the inbox.
    if (user.status === "inactive") Object.assign(updates, { status: "active", email_verified: true });
    const { error: updateError } = await supabase.from("users").update(updates).eq("id", user.id);
    if (updateError) throw updateError;
    return res.json({ success: true, message: "Password updated. You can now sign in." });
  } catch (err) {
    console.error("resetPassword:", err.message);
    return res.status(500).json({ success: false, message: "Unable to reset password right now" });
  }
};

/* =====================================================
   EXPORTS
   ===================================================== */
/* =====================================================
   VERIFICATION STATUS (polled by the "Check your inbox" page)
   Answers only verified true/false, never whether an account exists.
   ===================================================== */
const getVerificationStatus = async (req, res) => {
  try {
    const email = normalizeEmail(req.query?.email);
    res.set("Cache-Control", "no-store");
    if (!email) return res.json({ success: true, verified: false });
    const { data, error } = await supabase
      .from("users")
      .select("email_verified")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;
    return res.json({ success: true, verified: Boolean(data?.email_verified) });
  } catch (err) {
    console.error("getVerificationStatus:", err.message);
    return res.status(500).json({ success: false, message: "Unable to check verification status" });
  }
};

module.exports = {
  getVerificationStatus,
  createUser,
  verifyEmail,
  resendVerificationCode,
  getUsers,
  getUserById,
  updateUser,
  updateOwnProfile,
  getOwnProfile,
  deleteUser,
  loginUser,
  getProfileImage,
  updateProfileImage,
  deleteProfileImage,
  uploadProfileImage,
  changePassword,
  forgotPassword,
  resetPassword,
};
