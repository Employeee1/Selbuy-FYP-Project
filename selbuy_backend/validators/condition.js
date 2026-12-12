/**
 * Product conditions.
 * Business sellers list "new" items. Individual sellers list second-hand items,
 * graded as "like-new" (almost new), "used" or "fair" (well used, still works).
 */
const USED_CONDITIONS = ["like-new", "used", "fair"];

/** Lower-cases a condition and maps spelling variants to the stored value. */
function normalizeCondition(value) {
  const c = String(value || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (c === "likenew" || c === "almost-new") return "like-new";
  return c;
}

/** True for any second-hand condition (what individual sellers may list). */
const isUsedCondition = (value) => USED_CONDITIONS.includes(normalizeCondition(value));

module.exports = { USED_CONDITIONS, normalizeCondition, isUsedCondition };
