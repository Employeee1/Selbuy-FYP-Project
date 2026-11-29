import { useState, useEffect, useRef } from "react";
import { Link } from "react-router";
import { API_BASE } from "../../lib/api";

/**
 * Email verification (link only).
 * - After sign-up: shows "check your inbox" with a Resend link button.
 * - From the email: /verify-email?email=...&token=... verifies automatically.
 */
type Status = "waiting" | "verifying" | "success" | "error";
const VERIFIED_SIGNAL_KEY = "selbuyEmailVerified";

export default function VerifyOTP() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("waiting");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [deliveryNotice, setDeliveryNotice] = useState("");
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const startedRef = useRef(false); // stops a double request in React StrictMode

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const linkEmail = (params.get("email") || "").trim();
    const linkToken = (params.get("token") || "").trim();

    if (linkEmail && linkToken) {
      // remove the token from the address bar and browser history
      window.history.replaceState(null, "", window.location.pathname);
      setEmail(linkEmail);
      verifyWithLink(linkEmail, linkToken);
      return;
    }

    const savedEmail = localStorage.getItem("verifyEmail");
    if (!savedEmail) {
      window.location.href = "/signup";
      return;
    }
    setEmail(savedEmail);
    setDeliveryNotice(localStorage.getItem("verifyEmailNotice") || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (countdown > 0) timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  /* Tell the "Check your inbox" tab (same browser) that verification is done. */
  const announceVerified = (verifiedEmail: string) => {
    try {
      localStorage.setItem(VERIFIED_SIGNAL_KEY, JSON.stringify({ email: verifiedEmail.toLowerCase(), at: Date.now() }));
    } catch { /* storage unavailable: polling still covers it */ }
  };

  /* Waiting page: move to sign in as soon as the account is verified, whether the
     link was opened in another tab (storage event) or on another device (polling). */
  useEffect(() => {
    if (status !== "waiting" || !email) return;
    let done = false;
    const goToSignIn = () => {
      if (done) return;
      done = true;
      localStorage.removeItem("verifyEmail");
      localStorage.removeItem("verifyEmailNotice");
      localStorage.removeItem(VERIFIED_SIGNAL_KEY);
      window.location.href = "/signin?verified=1";
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== VERIFIED_SIGNAL_KEY || !e.newValue) return;
      try {
        if (JSON.parse(e.newValue).email === email.toLowerCase()) goToSignIn();
      } catch { /* ignore */ }
    };
    const check = async () => {
      try {
        const res = await fetch(`${API_BASE}/users/verification-status?email=${encodeURIComponent(email)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.verified) goToSignIn();
      } catch { /* server unreachable: try again next tick */ }
    };
    window.addEventListener("storage", onStorage);
    check();
    const timer = setInterval(check, 4000);
    return () => {
      window.removeEventListener("storage", onStorage);
      clearInterval(timer);
    };
  }, [status, email]);

  const verifyWithLink = async (linkEmail: string, token: string) => {
    setStatus("verifying");
    setError("");
    try {
      const response = await fetch(`${API_BASE}/users/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: linkEmail, token }),
      });
      const result = await response.json();

      if (!response.ok) {
        if (/already verified/i.test(result.message || "")) {
          setStatus("success");
          setInfo("Your email is already verified. You can close this tab and sign in.");
          announceVerified(linkEmail);
          return;
        }
        setStatus("error");
        setError(result.message || "This verification link is invalid or has expired.");
        return;
      }

      setStatus("success");
      setInfo("Email verified successfully! You can close this tab. The Selbuy page where you signed up will open the sign-in form.");
      announceVerified(linkEmail);
    } catch {
      setStatus("error");
      setError("Unable to connect to server");
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || resendLoading || !email) return;
    setResendLoading(true);
    setError("");
    setInfo("");
    try {
      const response = await fetch(`${API_BASE}/users/resend-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.message || "Failed to resend the verification link");
        return;
      }
      setStatus("waiting");
      setInfo("A new verification link has been sent to your email.");
      setDeliveryNotice("");
      localStorage.removeItem("verifyEmailNotice");
      setCountdown(60);
    } catch {
      setError("Unable to connect to server");
    } finally {
      setResendLoading(false);
    }
  };

  const maskEmail = (e: string) => {
    if (!e || !e.includes("@")) return e;
    const [user, domain] = e.split("@");
    if (user.length <= 2) return `${user[0]}***@${domain}`;
    return `${user.slice(0, 2)}${"•".repeat(Math.min(user.length - 2, 5))}@${domain}`;
  };

  const title =
    status === "verifying" ? "Verifying your email…"
    : status === "success" ? "Email verified"
    : status === "error" ? "Verification failed"
    : "Check your inbox";

  return (
    <div className="relative w-full">
      {deliveryNotice && status === "waiting" && (
        <p role="alert" className="mb-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
          {deliveryNotice} Use “Resend link” after the email service is corrected.
        </p>
      )}
      <div className="pointer-events-none absolute -top-20 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-indigo-500/10 blur-3xl" />

      {/* Logo */}
      <div className="relative mb-8 flex justify-center">
        <img src="/images/logo/bv2.png" alt="Logo" width={200} height={80} className="object-contain" />
      </div>

      {/* Header */}
      <div className="relative mb-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 ring-1 ring-indigo-500/20">
          {status === "verifying" ? (
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          ) : (
            <svg className="h-7 w-7 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6}
                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          )}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">{title}</h1>
        {status === "waiting" && (
          <>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">We sent a verification link to</p>
            <p className="mt-0.5 text-sm font-semibold text-gray-800 dark:text-gray-200">{maskEmail(email)}</p>
            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
              Open the email and click <span className="font-semibold">Verify email</span> to activate your account. The link is valid for 24 hours.
            </p>
          </>
        )}
      </div>

      {/* Alerts */}
      {error && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{error}</span>
        </div>
      )}
      {info && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{info}</span>
        </div>
      )}

      {/* Resend (waiting or failed) */}
      {(status === "waiting" || status === "error") && email && (
        <div className="mt-6 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {status === "error" ? "Need a new link?" : "Didn’t receive the email? Check your spam folder or"}
          </p>
          <button
            type="button"
            onClick={handleResend}
            disabled={resendLoading || countdown > 0}
            className="mt-3 flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:shadow-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {countdown > 0 ? `Resend in ${countdown}s` : resendLoading ? "Sending…" : "Resend link"}
          </button>
        </div>
      )}

      {/* Back */}
      <div className="mt-8 text-center">
        <Link
          to={status === "success" ? "/signin" : "/signup"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 transition hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          {status === "success" ? "Go to Sign In" : "Back to Sign Up"}
        </Link>
      </div>
    </div>
  );
}
