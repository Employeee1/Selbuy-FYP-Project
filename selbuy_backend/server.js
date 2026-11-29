require("dotenv").config();

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const http = require("http");
const { randomUUID } = require("crypto");

// Initialize Supabase
require("./config/supabase");

const userRoutes = require("./routes/UserRoutes");
const productRoutes = require("./routes/ProductRoutes");
const recommendationRoutes = require("./routes/recommendationRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const orderRoutes = require("./routes/OrderRoutes");
const bidRoutes = require("./routes/BidRoutes");
const sellerBidRoutes = require("./routes/SellerBidRoutes");
const sellerOrderRoutes = require("./routes/SellerOrderRoutes");
const permissionRoutes = require("./routes/permissionRoutes");
const cartRoutes = require("./routes/cartRoutes");
const guestRoutes = require("./routes/GuestRoutes");
const activityRoutes = require("./routes/ActivityRoutes");
const wishlistRoutes = require("./routes/WishlistRoutes");
const adminRoutes = require("./routes/adminRoutes");
const siteSettingsRoutes = require("./routes/siteSettingsRoutes");
const tasksRoutes = require("./routes/tasksRoutes");
const { attachRealtime } = require("./services/realtime");
const { closeExpiredAuctions } = require("./services/auctionService");

const app = express();

// =====================================================
// MIDDLEWARE
// =====================================================

const allowedOrigins = (
  process.env.FRONTEND_ORIGINS ||
  process.env.FRONTEND_ORIGIN ||
  "http://localhost:5173,http://127.0.0.1:5173"
).split(",").map((origin) => origin.trim()).filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// ✅ Cookie parser (needed for guest_id cookie)
app.use(cookieParser());

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
app.use("/api", (req, res, next) => {
  const cookieId = req.cookies?.guest_id || req.cookies?.anonymous_id;
  const headerId = req.headers["x-anonymous-id"] || req.headers["x-guest-id"];
  const anonymousId = [cookieId, headerId].find(
    (value) => typeof value === "string" && UUID_PATTERN.test(value)
  ) || randomUUID();

  req.anonymousId = anonymousId;
  if (!cookieId || !UUID_PATTERN.test(cookieId)) {
    res.cookie("guest_id", anonymousId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true",
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 180,
      path: "/",
    });
  }
  next();
});

// Guest tables (guest_cart, guest_wishlist, guest_views, user_activities.guest_id) reference
// public.guests. The guest ID above can be brand new, or its row may have been deleted after a
// login merge, so make sure the row exists before any guest write.
const guestSupabase = require("./config/supabase");
const GUEST_WRITE_PATH = /^\/(guest|cart|wishlist|activities|recommendations\/activity)/;
app.use("/api", async (req, res, next) => {
  if (!["POST", "PUT", "PATCH"].includes(req.method) || !GUEST_WRITE_PATH.test(req.path)) return next();
  try {
    const { error } = await guestSupabase
      .from("guests")
      .upsert({ id: req.anonymousId, last_seen: new Date().toISOString() }, { onConflict: "id" });
    if (error) console.warn("[guest] could not ensure guest record:", error.message);
  } catch (error) {
    console.warn("[guest] could not ensure guest record:", error.message);
  }
  next();
});

// =====================================================
// TEST ROUTE
// =====================================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Node.js + Supabase API is running",
  });
});

// =====================================================
// ROUTES
// =====================================================

// Mount the specific permission endpoints before /:id in UserRoutes so they
// are not swallowed by the generic user detail route.
app.use("/api/users", permissionRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/site-settings", siteSettingsRoutes);
app.use("/api/products", productRoutes);

// Recommendation routes
app.use("/api/recommendations", recommendationRoutes);
app.use("/api/notifications", notificationRoutes);

app.use("/api/orders", orderRoutes);
app.use("/api/bids", bidRoutes);
app.use("/api/seller/bids", sellerBidRoutes);
app.use("/api/seller/orders", sellerOrderRoutes);

// Cart routes (logged-in users)
app.use("/api/cart", cartRoutes);

// ✅ Guest routes (session, cart, views, merge)
app.use("/api", guestRoutes);

app.use("/api", activityRoutes);    // ✅ NEW — /api/activities
app.use("/api", wishlistRoutes); 
app.use("/api/tasks", tasksRoutes); // ✅ Premium task board
// =====================================================
// 404
// =====================================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// =====================================================
// ERROR HANDLER
// =====================================================

app.use((err, req, res, next) => {
  // Invalid JSON body
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ success: false, message: "Request body is not valid JSON" });
  }
  // Body or upload too large
  if (err?.type === "entity.too.large" || err?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ success: false, message: "File or request is too large (images: max 5 MB each)" });
  }
  // Other upload problems (wrong file type, too many files)
  if (err?.name === "MulterError" || /only .*images|image files are allowed/i.test(String(err?.message || ""))) {
    return res.status(400).json({ success: false, message: err.code === "LIMIT_UNEXPECTED_FILE" ? "Too many files (max 8 images)" : err.message });
  }
  console.error(err);
  res.status(500).json({
    success: false,
    message: "Internal server error",
  });
});

// =====================================================
// SERVER
// =====================================================

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
attachRealtime(server);

server.on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/`, {
        signal: AbortSignal.timeout(2000),
      });
      const health = await response.json();
      if (response.ok && health.message === "Node.js + Supabase API is running") {
        console.log(`Selbuy backend is already running on port ${PORT}; keeping the existing server.`);
        process.exit(0);
      }
    } catch {
      // The port is occupied, but it did not answer as a Selbuy API.
    }
    console.error(`Port ${PORT} is already in use by another service. Stop that service or set PORT to a free port.`);
    process.exit(1);
  }
  console.error(`Backend could not listen on port ${PORT}: ${error.message}`);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log("====================================");
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌐 http://localhost:${PORT}`);
  console.log(
    `📡 ML Service: ${process.env.ML_SERVICE_URL || "http://localhost:8000"}`
  );
  console.log("====================================");
  closeExpiredAuctions().catch((error) => {
    console.error("Initial auction closing pass failed:", error.message);
  });
  setInterval(() => {
    closeExpiredAuctions().catch((error) => {
      console.error("Scheduled auction closing pass failed:", error.message);
    });
  }, 60 * 1000);
});
