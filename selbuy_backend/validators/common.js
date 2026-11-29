const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isUuid = (v) => typeof v === "string" && UUID_RE.test(v);

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

/** 8-72 chars (bcrypt only uses the first 72 bytes), at least one letter and one digit. */
function passwordProblem(password) {
  if (typeof password !== "string" || !password) return "Password is required";
  if (password.length < 8) return "Password must be at least 8 characters";
  if (Buffer.byteLength(password, "utf8") > 72) return "Password must be 72 characters or fewer";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Password must contain at least one letter and one number";
  return null;
}

/** Pakistani mobile (03xxxxxxxxx / +923xxxxxxxxx) or a general international number with 10-15 digits. */
function normalizePhone(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 32 || !/^[+\d().\-\s]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (/^03\d{9}$/.test(digits) || /^923\d{9}$/.test(digits)) return raw;
  if (raw.startsWith("+") && digits.length >= 10 && digits.length <= 15) return raw;
  return null;
}

module.exports = { isUuid, normalizeEmail, passwordProblem, normalizePhone, UUID_RE };
