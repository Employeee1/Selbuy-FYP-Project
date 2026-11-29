const express = require("express");
const { mergeGuestData } = require("../services/GuestService");
const recommendationService = require("../services/recommendationService");
const { protect, requirePermission } = require("../middleware/auth");

const {
  createUser,
  verifyEmail,
  resendVerificationCode,
  getVerificationStatus,
  getUsers,
  getUserById,
  updateUser,
  updateOwnProfile,
  deleteUser,
  loginUser,
  getOwnProfile,
  changePassword,
  getProfileImage,
  updateProfileImage,
  deleteProfileImage,
  uploadProfileImage,
  forgotPassword,
  resetPassword,
} = require("../controllers/UserControllers");
const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

/* =====================================================
   MERGE GUEST AFTER LOGIN
   ===================================================== */
async function mergeGuestAfterLogin(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = async (body) => {
    const guestId = req.cookies?.guest_id || req.headers["x-guest-id"] || req.headers["x-anonymous-id"];
    const userId = body?.data?.id || body?.user?.id || body?.user?._id || null;

    if (guestId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(guestId)) && userId && body?.success) {
      try {
        await mergeGuestData(guestId, userId);
        await recommendationService.mergeAnonymous({ userId, anonymousId: guestId });
        res.clearCookie("guest_id", {
          path: "/",
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true",
        });
      } catch (error) {
        console.error("Guest data merge incomplete; retaining guest cookie for retry:", error.message);
        body.guestMergeWarning = "Your account is ready, but some guest activity could not be merged yet.";
      }
    }
    return originalJson(body);
  };
  next();
}

/* =====================================================
   AUTH
   ===================================================== */
// Brute-force protection (per IP + email)
const loginLimit = rateLimit({ name: "login", windowMs: 15 * 60 * 1000, max: 10, message: "Too many sign-in attempts. Please wait 15 minutes and try again." });
const signupLimit = rateLimit({ name: "signup", windowMs: 60 * 60 * 1000, max: 10, byEmail: false });
const otpLimit = rateLimit({ name: "otp", windowMs: 15 * 60 * 1000, max: 8, message: "Too many verification attempts. Please wait 15 minutes or request a new link." });
const resendLimit = rateLimit({ name: "resend", windowMs: 10 * 60 * 1000, max: 3, message: "A verification link was sent recently. Please wait a few minutes before asking again." });
const resetLimit = rateLimit({ name: "reset", windowMs: 30 * 60 * 1000, max: 5 });

router.post("/login", loginLimit, mergeGuestAfterLogin, loginUser);
router.post("/", signupLimit, createUser);
router.post("/verify-email", otpLimit, mergeGuestAfterLogin, verifyEmail);
router.post("/resend-code", resendLimit, resendVerificationCode);
router.get("/verification-status", rateLimit({ name: "verify-status", windowMs: 60 * 1000, max: 40, byEmail: false }), getVerificationStatus);
router.post("/forgot-password", resetLimit, forgotPassword);
router.post("/reset-password", resetLimit, resetPassword);

/* =====================================================
   CHANGE PASSWORD (must come BEFORE /:id)
   ===================================================== */
router.put("/change-password", protect, rateLimit({ name: "change-pw", windowMs: 15 * 60 * 1000, max: 8, byEmail: false }), changePassword);
router.get("/profile", protect, getOwnProfile);
router.put("/profile", protect, requirePermission("profile", "edit"), updateOwnProfile);

/* =====================================================
   PROFILE IMAGE
   ===================================================== */
router.get("/profile-image", protect, requirePermission("profile", "view"), getProfileImage);
router.put("/profile-image", protect, requirePermission("profile", "edit"), uploadProfileImage, updateProfileImage);
router.delete("/profile-image", protect, requirePermission("profile", "edit"), deleteProfileImage);

/* =====================================================
   USERS CRUD
   ===================================================== */
router.get("/", protect, requirePermission("users", "view"), getUsers);
router.get("/:id", protect, requirePermission("users", "view"), getUserById);
router.put("/:id", protect, requirePermission("users", "manage"), updateUser);
router.delete("/:id", protect, requirePermission("users", "delete"), deleteUser);

module.exports = router;
