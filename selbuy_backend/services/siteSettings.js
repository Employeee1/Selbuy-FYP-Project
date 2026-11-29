const DEFAULT_SITE_SETTINGS = Object.freeze({
  systemName: "Selbuy",
  theme: "light",
  logoUrl: "",
  faviconUrl: "",
  heroImageUrl: "",
  primaryColor: "#2F54F5",
  secondaryColor: "#8B3FEF",
  navbar: {
    showSearch: true,
    showCategories: true,
    showLogin: true,
    showSignup: true,
    showSell: true,
  },
  footer: {
    enabled: true,
    description: "A trusted marketplace for everyday finds.",
    email: "",
    phone: "",
    address: "",
  },
  company: {
    name: "Selbuy",
    email: "",
    phone: "",
    address: "",
    description: "",
  },
  general: {
    allowBuyerRegistration: true,
    allowSellerRegistration: true,
    supportEmail: "",
  },
});

const BOOL_KEYS = {
  navbar: ["showSearch", "showCategories", "showLogin", "showSignup", "showSell"],
  footer: ["enabled"],
  general: ["allowBuyerRegistration", "allowSellerRegistration"],
};
const TEXT_LIMITS = {
  systemName: 80,
  logoUrl: 1000,
  faviconUrl: 1000,
  heroImageUrl: 1000,
  "footer.description": 1000,
  "footer.email": 254,
  "footer.phone": 64,
  "footer.address": 500,
  "company.name": 120,
  "company.email": 254,
  "company.phone": 64,
  "company.address": 500,
  "company.description": 2000,
  "general.supportEmail": 254,
};

function mergeSiteSettings(value) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...input,
    navbar: { ...DEFAULT_SITE_SETTINGS.navbar, ...(input.navbar || {}) },
    footer: { ...DEFAULT_SITE_SETTINGS.footer, ...(input.footer || {}) },
    company: { ...DEFAULT_SITE_SETTINGS.company, ...(input.company || {}) },
    general: { ...DEFAULT_SITE_SETTINGS.general, ...(input.general || {}) },
  };
}

function validateSiteSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "Site settings must be an object";
  }
  if (value.theme !== undefined && !["light", "dark"].includes(value.theme)) {
    return "Theme must be light or dark";
  }
  for (const key of ["primaryColor", "secondaryColor"]) {
    if (value[key] !== undefined && !/^#[0-9a-f]{6}$/i.test(String(value[key]))) {
      return key + " must be a six-digit hex color";
    }
  }
  for (const [path, max] of Object.entries(TEXT_LIMITS)) {
    const [section, field] = path.split(".");
    const current = field ? value[section]?.[field] : value[section];
    if (current !== undefined && (typeof current !== "string" || current.length > max)) {
      return path + " must be text no longer than " + max + " characters";
    }
  }
  for (const [section, keys] of Object.entries(BOOL_KEYS)) {
    for (const key of keys) {
      const current = value[section]?.[key];
      if (current !== undefined && typeof current !== "boolean") {
        return section + "." + key + " must be a boolean";
      }
    }
  }
  for (const key of ["logoUrl", "faviconUrl", "heroImageUrl"]) {
    const url = value[key];
    if (url && !/^https:\/\//i.test(url) && !/^\/(?!\/)/.test(url)) {
      return key + " must be a public https URL or local path";
    }
  }
  return null;
}

module.exports = { DEFAULT_SITE_SETTINGS, mergeSiteSettings, validateSiteSettings };
