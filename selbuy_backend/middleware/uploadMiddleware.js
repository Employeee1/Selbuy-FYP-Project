// D:\Selbuy\backend\middleware\uploadMiddleware.js
const multer = require("multer");

// Store file in memory (Buffer) — controller Supabase Storage me upload karega
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files are allowed (JPG, PNG, WebP)"));
    }
    cb(null, true);
  },
});

// Field name must match frontend: FormData.append("image", file)
exports.uploadProfileImage = upload.single("image");
exports.uploadProductImages = upload.array("images", 8);
exports.uploadSiteAsset = upload.single("asset");
