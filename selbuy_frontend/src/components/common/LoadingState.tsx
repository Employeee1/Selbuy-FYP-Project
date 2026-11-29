/**
 * Shared loading animations, so every page shows the same kind of loader
 * (light + dark mode). Use:
 *   <LoadingState label="Loading orders…" />                      spinner
 *   <LoadingState variant="table" rows={6} label="Loading…" />    table skeleton
 *   <LoadingState variant="cards" rows={4} label="Loading…" />    stat-card skeleton
 *   <Spinner size="sm" />                                          inline spinner (buttons, small areas)
 */

type SpinnerSize = "sm" | "md" | "lg";

const SPINNER_SIZE: Record<SpinnerSize, string> = {
  sm: "h-4 w-4 border-2",
  md: "h-8 w-8 border-[3px]",
  lg: "h-11 w-11 border-[3px]",
};

export function Spinner({ size = "md", className = "" }: { size?: SpinnerSize; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-slate-200 border-t-indigo-600 dark:border-gray-700 dark:border-t-indigo-400 ${SPINNER_SIZE[size]} ${className}`}
    />
  );
}

function SrLabel({ label }: { label: string }) {
  return <span className="sr-only">{label}</span>;
}

export default function LoadingState({
  label = "Loading…",
  variant = "spinner",
  rows = 5,
  className = "",
}: {
  label?: string;
  variant?: "spinner" | "table" | "cards";
  rows?: number;
  className?: string;
}) {
  if (variant === "table") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 ${className}`}
      >
        <SrLabel label={label} />
        <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-5 py-4 dark:border-gray-800 dark:bg-gray-800/60">
          <Spinner size="sm" />
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
              <div className="h-12 w-12 shrink-0 rounded-xl bg-gray-200/80 dark:bg-white/[0.06]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/5 rounded bg-gray-200/80 dark:bg-white/[0.06]" />
                <div className="h-3 w-1/4 rounded bg-gray-100 dark:bg-white/[0.04]" />
              </div>
              <div className="hidden h-3.5 w-20 rounded bg-gray-200/80 sm:block dark:bg-white/[0.06]" />
              <div className="h-7 w-16 rounded-lg bg-gray-100 dark:bg-white/[0.04]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "cards") {
    return (
      <div role="status" aria-live="polite" className={`space-y-4 ${className}`}>
        <SrLabel label={label} />
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <Spinner size="sm" /> {label}
        </div>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="h-[120px] animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-gray-200/60 dark:bg-white/[0.05]" />
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex min-h-[40vh] flex-col items-center justify-center gap-3 ${className}`}
    >
      <Spinner size="lg" />
      <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
    </div>
  );
}
