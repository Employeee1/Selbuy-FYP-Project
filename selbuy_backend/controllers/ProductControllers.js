const { BIDDING_ENABLED } = require("../config/features");
const supabase = require("../config/supabase");
const { randomUUID } = require("crypto");
const { validateProductFields } = require("../validators/product");
const { USED_CONDITIONS, normalizeCondition, isUsedCondition } = require("../validators/condition");
const { correctSearch, tokenize } = require("../services/searchCorrection");

const PRODUCT_IMAGE_BUCKET = process.env.PRODUCTS_BUCKET_NAME || process.env.BUCKET_NAME || "product-images";

const isMissingColumns = (error) =>
  ["42703", "PGRST204"].includes(error?.code);

const uploadProductImages = async (req, res) => {
  const files = req.files || [];
  if (!files.length) {
    return res.status(400).json({ success: false, message: "Select at least one product image" });
  }
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  if (files.some((file) => !allowedTypes.has(file.mimetype))) {
    return res.status(400).json({ success: false, message: "Use JPG, PNG, or WebP images" });
  }
  const uploadedPaths = [];
  try {
    const urls = [];
    for (const file of files) {
      const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" })[file.mimetype];
      const path = `products/${req.user.id}/${randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).upload(path, file.buffer, {
        contentType: file.mimetype,
        cacheControl: "3600",
        upsert: false,
      });
      if (error) throw error;
      uploadedPaths.push(path);
      const { data } = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path);
      urls.push(data.publicUrl);
    }
    return res.status(201).json({ success: true, data: urls });
  } catch (error) {
    if (uploadedPaths.length) {
      await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove(uploadedPaths).catch(() => undefined);
    }
    console.error("Product image upload failed:", error.message);
    const bucketMissing = /bucket not found|not found.*bucket/i.test(String(error.message || ""));
    return res.status(bucketMissing ? 503 : 500).json({
      success: false,
      message: bucketMissing
        ? "Product image storage is not configured. Apply backend migration 010_product_image_storage.sql."
        : "Unable to upload product images. Please retry or contact support.",
    });
  }
};

// =====================================================
// CREATE PRODUCT (Seller only)
// =====================================================
const createProduct = async (req, res) => {
  try {
    const {
      title,
      description,
      price,
      old_price,
      category,
      condition,
      location,
      images, // array of URLs (Supabase bucket)
      is_auction = false,
      auction_end,
      stock = 1,
    } = req.body;
    const seller_id = req.user.id;
    const sellerType = String(req.user.seller_type || "").toLowerCase();
    const normalizedCondition = normalizeCondition(condition);
    const auctionEnabled = is_auction === true;
    const stockCount = Number(stock);
    if (auctionEnabled && !BIDDING_ENABLED) {
      return res.status(400).json({ success: false, message: "Live bidding is not available yet. List the item at a fixed price." });
    }

    // Full field validation (lengths, price limits, real category, image links, auction window)
    const checked = validateProductFields(
      { title, description, price, old_price, category, condition, location, images, is_auction, auction_end, stock },
      { partial: false }
    );
    if (checked.error) return res.status(400).json({ success: false, message: checked.error });
    if (!normalizedCondition) {
      return res.status(400).json({ success: false, message: "Choose the product condition (New or Used)" });
    }

    if (
      typeof title !== "string" ||
      !title.trim() ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      typeof category !== "string" ||
      !category.trim() ||
      !Number.isInteger(stockCount) ||
      stockCount < 1 ||
      stockCount > 100000
    ) {
      return res.status(400).json({
        success: false,
        message: "A title, category, positive price, and valid stock quantity are required",
      });
    }
    if (!Array.isArray(images) || images.length === 0 || images.some((image) => typeof image !== "string" || !image.trim())) {
      return res.status(400).json({
        success: false,
        message: "At least one uploaded product image is required",
      });
    }
    if (sellerType === "individual" && !isUsedCondition(normalizedCondition)) {
      return res.status(400).json({
        success: false,
        message: "Individual sellers may list used products only",
      });
    }
    if (sellerType === "business" && normalizedCondition !== "new") {
      return res.status(400).json({
        success: false,
        message: "Business sellers may list new products only",
      });
    }
    if (auctionEnabled && sellerType !== "individual") {
      return res.status(400).json({
        success: false,
        message: "Live auctions require a seller classified as individual",
      });
    }
    const auctionEnd = auction_end ? new Date(auction_end) : null;
    if (auctionEnabled && (!auctionEnd || Number.isNaN(auctionEnd.getTime()) || auctionEnd <= new Date())) {
      return res.status(400).json({
        success: false,
        message: "Auction listings require a valid future closing time",
      });
    }

    const productData = {
      title: checked.data.title,
      description: checked.data.description ?? null,
      price: checked.data.price,
      old_price: auctionEnabled ? null : checked.data.old_price ?? null,
      category: checked.data.category,
      condition: checked.data.condition,
      location: checked.data.location ?? null,
      images: checked.data.images,
      is_auction: auctionEnabled,
      auction_end: auctionEnabled ? auctionEnd.toISOString() : null,
      stock: auctionEnabled ? 1 : stockCount,
      seller_id,
      status: "pending",
      views: 0,
    };
    let { data, error } = await supabase
      .from("products")
      .insert([productData])
      .select()
      .single();

    if (isMissingColumns(error)) {
      if (auctionEnabled && /auction_end/i.test(error.message || "")) {
        return res.status(409).json({
          success: false,
          message: "Auction listings require the additive auction database migration. Existing fixed-price listings are still available.",
        });
      }
      const compatibleData = { ...productData };
      delete compatibleData.stock;
      delete compatibleData.auction_end;
      ({ data, error } = await supabase
        .from("products")
        .insert([compatibleData])
        .select()
        .single());
    }

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      data,
    });
  } catch (error) {
    console.error("Create Product Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET ALL PRODUCTS (Public - Landing page)
// Supports: category, location, search, limit, page
// =====================================================
const getAllProducts = async (req, res) => {
  try {
    const {
      category,
      location,
      search,
      limit = 120,
      page = 1,
      is_auction,
      min_price,
      max_price,
      condition,
      seller_type,
      sort = "newest",
      exact,
    } = req.query;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 120));
    const from = (pageNum - 1) * limitNum;
    const to = from + limitNum - 1;
    if (!["newest", "price_asc", "price_desc", "relevance"].includes(String(sort))) {
      return res.status(400).json({ success: false, message: "Invalid sort order" });
    }
    if (seller_type && !["individual", "business"].includes(String(seller_type).toLowerCase())) {
      return res.status(400).json({ success: false, message: "Invalid seller type filter" });
    }

    let query = supabase
      .from("products")
      .select(
        `
        id, title, description, price, old_price, category, condition,
        location, images, status, views, rating, is_auction, created_at,
        seller:users(id, name, email, seller_type)
      `,
        { count: "exact" }
      )
      .eq("status", "active")
      .range(from, to);

    if (category && String(category).trim()) {
      query = query.eq("category", String(category).trim());
    }

    if (location && String(location).trim() && location !== "All") {
      query = query.ilike("location", `%${String(location).trim().replace(/[%_]/g, "")}%`);
    }

    // Search: every word must appear in the title, description or category (in any order).
    // Misspelled words are corrected first ("ipone" -> "iphone"); exact=1 searches the words as typed.
    let searchCorrection = null;
    if (search && String(search).trim()) {
      const typed = String(search).trim().slice(0, 100);
      let words = tokenize(typed).slice(0, 8);
      if (String(exact) !== "1") {
        const result = await correctSearch(typed);
        if (result.changed) {
          searchCorrection = { original: typed, corrected: result.corrected };
          words = result.words.slice(0, 8);
        }
      }
      for (const word of words) {
        query = query.or(`title.ilike.%${word}%,description.ilike.%${word}%,category.ilike.%${word}%`);
      }
    }

    if (!BIDDING_ENABLED) {
      query = query.not("is_auction", "is", true);
    } else if (is_auction === "true" || is_auction === true) {
      query = query.eq("is_auction", true);
    } else if (is_auction === "false" || is_auction === false) {
      query = query.eq("is_auction", false);
    }
    if (condition && String(condition).trim()) {
      const wanted = normalizeCondition(condition);
      // "Used" means any second-hand grade (Like new, Used, Fair).
      query = wanted === "used"
        ? query.in("condition", [...USED_CONDITIONS, "Used"])
        : query.ilike("condition", wanted);
    }
    if (min_price !== undefined && String(min_price).trim() !== "") {
      const value = Number(min_price);
      if (!Number.isFinite(value) || value < 0) {
        return res.status(400).json({ success: false, message: "Invalid minimum price" });
      }
      query = query.gte("price", value);
    }
    if (max_price !== undefined && String(max_price).trim() !== "") {
      const value = Number(max_price);
      if (!Number.isFinite(value) || value < 0) {
        return res.status(400).json({ success: false, message: "Invalid maximum price" });
      }
      query = query.lte("price", value);
    }
    if (
      min_price !== undefined &&
      max_price !== undefined &&
      String(min_price).trim() !== "" &&
      String(max_price).trim() !== "" &&
      Number(min_price) > Number(max_price)
    ) {
      return res.status(400).json({ success: false, message: "Minimum price cannot exceed maximum price" });
    }
    if (seller_type && ["individual", "business"].includes(String(seller_type).toLowerCase())) {
      const { data: sellers, error: sellerError } = await supabase
        .from("users")
        .select("id")
        .eq("role", "seller")
        .eq("seller_type", String(seller_type).toLowerCase());
      if (sellerError) {
        if (isMissingColumns(sellerError) && /seller_type/i.test(sellerError.message || "")) {
          return res.status(409).json({
            success: false,
            message: "Seller-type filtering requires the additive marketplace migration.",
          });
        }
        throw sellerError;
      }
      const sellerIds = (sellers || []).map((seller) => seller.id);
      if (!sellerIds.length) {
        return res.status(200).json({ success: true, count: 0, total: 0, page: pageNum, data: [] });
      }
      query = query.in("seller_id", sellerIds);
    }
    if (sort === "price_asc") {
      query = query.order("price", { ascending: true });
    } else if (sort === "price_desc") {
      query = query.order("price", { ascending: false });
    } else if (sort === "relevance" && search) {
      query = query.order("views", { ascending: false }).order("created_at", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, error, count } = await query;

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      count: count || 0,
      total: count || 0,
      page: pageNum,
      data: data || [],
      ...(searchCorrection ? { searchCorrection } : {}),
    });
  } catch (error) {
    console.error("Get Products Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET SINGLE PRODUCT
// =====================================================
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("products")
      .select(
        `
        *,
        seller:users(id, name, email)
      `
      )
      .eq("id", id)
      .single();

    if (error || !data) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (data.is_auction && !BIDDING_ENABLED && req.user?.role !== "admin" && String(req.user?.id || "") !== String(data.seller_id)) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (
      data.status !== "active" &&
      req.user?.role !== "admin" &&
      req.user?.id !== data.seller_id
    ) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    // Increase views (fire-and-forget)
    await supabase
      .from("products")
      .update({ views: (data.views || 0) + 1 })
      .eq("id", id);

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get Product By Id Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET SELLER PRODUCTS (Seller Dashboard)
// =====================================================
const getSellerProducts = async (req, res) => {
  try {
    const { seller_id } = req.params;
    if (req.user.role !== "admin" && req.user.id !== seller_id) {
      return res.status(403).json({ success: false, message: "You cannot view another seller's listings" });
    }

    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("seller_id", seller_id)
      .order("created_at", { ascending: false });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      count: data?.length || 0,
      data: data || [],
    });
  } catch (error) {
    console.error("Get Seller Products Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// UPDATE PRODUCT
// =====================================================
const updateProduct = async (req, res) => {
  try {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, "images") &&
        (!Array.isArray(req.body.images) || req.body.images.length === 0 ||
         req.body.images.some((image) => typeof image !== "string" || !image.trim()))) {
      return res.status(400).json({ success: false, message: "At least one product image is required" });
    }
    const { id } = req.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    let { data: product, error: fetchError } = await supabase
      .from("products")
      .select("id, seller_id, condition, is_auction, auction_end, price, status, title, description, images, category")
      .eq("id", id)
      .single();
    if (isMissingColumns(fetchError) && /auction_end/i.test(fetchError.message || "")) {
      ({ data: product, error: fetchError } = await supabase
        .from("products")
        .select("id, seller_id, condition, is_auction")
        .eq("id", id)
        .single());
      if (product) product.auction_end = null;
    }
    if (fetchError || !product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (req.user.role !== "admin" && product.seller_id !== req.user.id) {
      return res.status(403).json({ success: false, message: "You cannot edit another seller's listing" });
    }

    const allowedFields = [
      "title", "description", "price", "old_price", "category",
      "condition", "location", "images", "is_auction", "auction_end", "stock",
    ];
    const updateData = Object.fromEntries(
      allowedFields
        .filter((key) => Object.prototype.hasOwnProperty.call(req.body, key))
        .map((key) => [key, req.body[key]])
    );
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ success: false, message: "No editable product fields provided" });
    }
    // The edit form re-sends an unchanged closing time; only validate it when it actually changes.
    if (updateData.auction_end && product.auction_end &&
        new Date(updateData.auction_end).getTime() === new Date(product.auction_end).getTime()) {
      delete updateData.auction_end;
    }
    if (updateData.old_price !== undefined && updateData.price === undefined) {
      updateData.price = product.price; // compare crossed-out price with the current price
    }
    const checked = validateProductFields(updateData, { partial: true });
    if (checked.error) return res.status(400).json({ success: false, message: checked.error });
    Object.assign(updateData, checked.data);

    // Once bidding has started, the seller may not move the goalposts.
    if (product.is_auction && req.user.role !== "admin" &&
        ["price", "is_auction", "auction_end"].some((k) => updateData[k] !== undefined &&
          String(updateData[k]) !== String(k === "price" ? product.price : product[k]))) {
      const { count: bidCount } = await supabase
        .from("bids")
        .select("id", { count: "exact", head: true })
        .eq("product_id", id);
      if (bidCount && bidCount > 0) {
        return res.status(409).json({
          success: false,
          message: "This auction already has bids, so its starting price and closing time can no longer be changed",
        });
      }
    }

    // A seller who changes what buyers see on an approved listing sends it back for admin review.
    if (req.user.role === "seller" && String(product.status).toLowerCase() === "active" &&
        ["title", "description", "images", "category", "condition"].some((k) =>
          updateData[k] !== undefined &&
          JSON.stringify(updateData[k] ?? null) !== JSON.stringify((product)[k] ?? null))) {
      updateData.status = "pending";
    }
    if (updateData.title !== undefined && (typeof updateData.title !== "string" || !updateData.title.trim())) {
      return res.status(400).json({ success: false, message: "A valid product title is required" });
    }
    if (updateData.price !== undefined && (!Number.isFinite(Number(updateData.price)) || Number(updateData.price) <= 0)) {
      return res.status(400).json({ success: false, message: "Price must be greater than zero" });
    }
    if (req.user.role === "seller") {
      const sellerType = String(req.user.seller_type || "").toLowerCase();
      const conditionValue = normalizeCondition(updateData.condition ?? product.condition);
      const auctionEnabled = updateData.is_auction ?? product.is_auction;
      if (auctionEnabled && sellerType !== "individual") {
        return res.status(400).json({
          success: false,
          message: "Live auctions require a seller classified as individual",
        });
      }
      if (sellerType === "individual" && !isUsedCondition(conditionValue)) {
        return res.status(400).json({ success: false, message: "Individual sellers may list used products only" });
      }
      if (sellerType === "business" && (conditionValue !== "new" || auctionEnabled)) {
        return res.status(400).json({ success: false, message: "Business sellers may list new products at fixed prices only" });
      }
      if (updateData.stock !== undefined && (!Number.isInteger(Number(updateData.stock)) || Number(updateData.stock) < 1)) {
        return res.status(400).json({ success: false, message: "Stock must be a positive whole number" });
      }
      if (updateData.stock !== undefined) updateData.stock = Number(updateData.stock);
      if (auctionEnabled && sellerType) {
        const auctionEnd = updateData.auction_end
          ? new Date(updateData.auction_end)
          : product.auction_end ? new Date(product.auction_end) : null;
        if (!auctionEnd || Number.isNaN(auctionEnd.getTime()) || auctionEnd <= new Date()) {
          return res.status(400).json({ success: false, message: "Auction listings require a valid future closing time" });
        }
        updateData.auction_end = auctionEnd.toISOString();
        updateData.stock = 1;
      } else if (updateData.auction_end !== undefined) {
        updateData.auction_end = null;
      }
    }
    if (updateData.title) updateData.title = updateData.title.trim();
    updateData.updated_at = new Date().toISOString();

    let { data, error } = await supabase
      .from("products")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (isMissingColumns(error)) {
      if (Object.prototype.hasOwnProperty.call(updateData, "auction_end")) {
        return res.status(409).json({
          success: false,
          message: "Auction timing requires the additive marketplace migration.",
        });
      }
      const compatibleData = { ...updateData };
      delete compatibleData.stock;
      ({ data, error } = await supabase
        .from("products")
        .update(compatibleData)
        .eq("id", id)
        .select()
        .single());
    }

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data,
    });
  } catch (error) {
    console.error("Update Product Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// DELETE PRODUCT
// =====================================================
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, seller_id")
      .eq("id", id)
      .maybeSingle();
    if (productError) throw productError;
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    if (req.user.role !== "admin" && product.seller_id !== req.user.id) {
      return res.status(403).json({ success: false, message: "You cannot remove another seller's listing" });
    }

    const { error } = await supabase.from("products").delete().eq("id", id);

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    console.error("Delete Product Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET CATEGORIES (distinct from products)
// =====================================================
const getCategories = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("category")
      .eq("status", "active");

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    const counts = {};
    (data || []).forEach((row) => {
      const c = row.category || "Other";
      counts[c] = (counts[c] || 0) + 1;
    });

    const categories = Object.entries(counts).map(([name, count]) => ({
      name,
      count,
    }));

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    console.error("Get Categories Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const updateSellerProductStatus = async (req, res) => {
  const nextStatus = req.body?.status;
  if (!["active", "inactive"].includes(nextStatus)) {
    return res.status(400).json({ success: false, message: "Status must be active or inactive" });
  }
  try {
    const { data: product, error: lookupError } = await supabase
      .from("products")
      .select("id, seller_id, status")
      .eq("id", req.params.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!product || product.seller_id !== req.user.id) {
      return res.status(404).json({ success: false, message: "Listing not found" });
    }
    if (!["active", "inactive"].includes(product.status)) {
      return res.status(409).json({ success: false, message: "Only approved listings may be activated or deactivated" });
    }
    const { data, error } = await supabase
      .from("products")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", product.id)
      .select("*")
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Seller listing status update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update listing status" });
  }
};

module.exports = {
  uploadProductImages,
  createProduct,
  getAllProducts,
  getProductById,
  getSellerProducts,
  updateProduct,
  deleteProduct,
  updateSellerProductStatus,
  getCategories,
};
