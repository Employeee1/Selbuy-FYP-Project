/** Second-hand grades an individual seller can choose (stored values, lower-case). */
export const USED_CONDITIONS = [
  { value: "like-new", label: "Like new" },
  { value: "used", label: "Used" },
  { value: "fair", label: "Fair" },
] as const;

const LABELS: Record<string, string> = {
  new: "New",
  "like-new": "Like new",
  used: "Used",
  fair: "Fair",
  refurbished: "Refurbished",
};

/** Shows a stored condition as a label, e.g. "like-new" -> "Like new". */
export function displayCondition(condition?: string | null): string {
  const c = String(condition || "").trim();
  return LABELS[c.toLowerCase().replace(/[\s_]+/g, "-")] || c;
}

/** True for any second-hand grade (Like new, Used, Fair) and refurbished items. */
export const isUsedCondition = (condition?: string | null) =>
  /used|second|refurb|like-?\s?new|fair/i.test(condition || "");
