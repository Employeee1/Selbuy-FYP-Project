/**
 * Small in-memory rate limiter (no extra package needed).
 * Protects login / signup / OTP / password-reset endpoints from brute force.
 * Key = client IP + (optional) email from the body, so one attacker cannot try
 * thousands of passwords or 6-digit codes for an account.
 */
const buckets = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets) if (entry.resetAt <= now) buckets.delete(key);
}, 60_000).unref();

function rateLimit({ windowMs, max, name, byEmail = true, message }) {
  return (req, res, next) => {
    const ip = req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown";
    const email = byEmail && typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const key = `${name}|${ip}|${email}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        success: false,
        message: message || `Too many attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
      });
    }
    return next();
  };
}

module.exports = { rateLimit };
