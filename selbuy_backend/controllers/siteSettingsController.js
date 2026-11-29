const { randomUUID } = require("crypto");
const supabase = require("../config/supabase");
const {
  DEFAULT_SITE_SETTINGS,
  mergeSiteSettings,
  validateSiteSettings,
} = require("../services/siteSettings");

const BUCKET = process.env.SITE_ASSETS_BUCKET || "site-assets";

async function readSiteSettings() {
  const { data, error } = await supabase
    .from("platform_settings")
    .select("key, value")
    .in("key", ["site_config", "site_theme"]);
  if (error) throw error;
  const rows = new Map((data || []).map((row) => [row.key, row.value]));
  const config = mergeSiteSettings(rows.get("site_config"));
  const legacyTheme = rows.get("site_theme");
  if (!rows.has("site_config") && (legacyTheme === "dark" || legacyTheme === "light")) {
    config.theme = legacyTheme;
  } else if (!rows.has("site_config") && legacyTheme?.theme) {
    config.theme = legacyTheme.theme === "dark" ? "dark" : "light";
  }
  return config;
}

exports.getPublicSettings = async (_req, res) => {
  try {
    return res.json({ success: true, settings: await readSiteSettings() });
  } catch (error) {
    console.error("Public site settings lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load site settings" });
  }
};

exports.getTheme = async (_req, res) => {
  try {
    const settings = await readSiteSettings();
    return res.json({ success: true, theme: settings.theme, settings });
  } catch (error) {
    console.error("Site theme lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load site theme" });
  }
};

exports.saveSiteSettings = async (req, res) => {
  const validationError = validateSiteSettings(req.body?.settings);
  if (validationError) {
    return res.status(400).json({ success: false, message: validationError });
  }
  try {
    const current = await readSiteSettings();
    const next = mergeSiteSettings({
      ...current,
      ...req.body.settings,
      navbar: { ...current.navbar, ...(req.body.settings.navbar || {}) },
      footer: { ...current.footer, ...(req.body.settings.footer || {}) },
      company: { ...current.company, ...(req.body.settings.company || {}) },
      general: { ...current.general, ...(req.body.settings.general || {}) },
    });
    const now = new Date().toISOString();
    const { error: configError } = await supabase.from("platform_settings").upsert({
      key: "site_config",
      value: next,
      updated_by: req.user.id,
      updated_at: now,
    }, { onConflict: "key" });
    if (configError) throw configError;

    const { error: themeError } = await supabase.from("platform_settings").upsert({
      key: "site_theme",
      value: next.theme,
      updated_by: req.user.id,
      updated_at: now,
    }, { onConflict: "key" });
    if (themeError) throw themeError;
    return res.json({ success: true, settings: next });
  } catch (error) {
    console.error("Site settings save failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to save site settings" });
  }
};

exports.uploadSiteAsset = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: "Choose a logo, favicon, or image file" });
  }
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"]);
  if (!allowedTypes.has(req.file.mimetype)) {
    return res.status(400).json({ success: false, message: "Use PNG, JPG, WebP, GIF, SVG, or ICO images" });
  }
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
  };
  const path = "branding/" + randomUUID() + "." + extensions[req.file.mimetype];
  try {
    const { error } = await supabase.storage.from(BUCKET).upload(path, req.file.buffer, {
      contentType: req.file.mimetype,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) throw error;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return res.status(201).json({ success: true, url: data.publicUrl });
  } catch (error) {
    console.error("Site asset upload failed:", error.message);
    const missingBucket = /bucket not found|not found.*bucket/i.test(String(error.message || ""));
    return res.status(missingBucket ? 503 : 500).json({
      success: false,
      message: missingBucket
        ? "Site asset storage is not configured. Apply migration 011_site_branding_storage.sql."
        : "Unable to upload site asset",
    });
  }
};

exports.DEFAULT_SITE_SETTINGS = DEFAULT_SITE_SETTINGS;
