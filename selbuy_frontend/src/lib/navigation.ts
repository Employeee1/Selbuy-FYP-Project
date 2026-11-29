/**
 * Client-side navigation from anywhere (plain functions, inline handlers, non-component code).
 * App registers react-router's navigate() here, so internal page changes no longer do a
 * full browser reload (which re-downloads and re-runs the whole app).
 */
type NavigateFn = (to: string, opts?: { replace?: boolean }) => void;

let routerNavigate: NavigateFn | null = null;

export function registerNavigate(fn: NavigateFn | null) {
  routerNavigate = fn;
}

export function appNavigate(to: string, opts?: { replace?: boolean }) {
  const isInternal = to.startsWith("/") && !to.startsWith("//");
  if (routerNavigate && isInternal) {
    routerNavigate(to, opts);
    return;
  }
  if (opts?.replace) window.location.replace(to);
  else window.location.href = to;
}
