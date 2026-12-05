/** Shows "Pre-owned" / "preowned" listings as "Used" everywhere in the UI. */
export function displayCondition(condition?: string | null): string {
  const c = String(condition || "").trim();
  if (/^pre-?owned$/i.test(c)) return "Used";
  return c;
}
