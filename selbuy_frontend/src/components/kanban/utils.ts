export function formatTaskTime(value?: string | null): string {
  if (!value) return "—";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "—";
  const now = Date.now();
  const diffMs = now - time;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHrs = Math.floor(diffMs / 3_600_000);
  if (diffHrs < 24) return `${diffHrs} h ago`;
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays < 30) return `${diffDays} d ago`;
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
