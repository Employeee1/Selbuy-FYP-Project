import { useState, ChangeEvent, FormEvent } from "react";
import { Link } from "react-router";
import Label from "../form/Label";
import Input from "../form/input/InputField";
import { API_BASE } from "../../lib/api";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    if (errorMsg) setErrorMsg("");
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setErrorMsg("Please enter your email address.");
      return;
    }

    if (!emailRegex.test(trimmedEmail)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const response = await fetch(`${API_BASE}/users/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        setErrorMsg(result.message || "Unable to send the reset link. Please try again.");
        return;
      }
      setSubmitted(true);
    } catch {
      setErrorMsg("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden px-4 py-10">
      {/* Background image */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage:
            "url('https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1920&q=80')",
        }}
      />
      {/* Dark overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950/85 via-indigo-950/75 to-slate-900/80" />
      {/* Soft glow accents */}
      <div className="pointer-events-none absolute -left-24 top-20 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl" />

      {/* Centered card */}
      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-2xl border border-white/10 bg-white/95 p-7 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-gray-900/90 sm:p-9">
          {/* Logo */}
          <div className="mb-6 flex justify-center">
            <img
              src="/images/logo/bv2.png"
              alt="Elexoft Technologies"
              className="h-12 w-auto object-contain sm:h-14"
            />
          </div>

          <div className="mb-6 text-center">
            <h1 className="mb-2 text-xl font-semibold text-gray-800 dark:text-white/90 sm:text-2xl">
              Forgot Password
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Enter your registered email and we&apos;ll send you a link to
              reset your password.
            </p>
          </div>

          {submitted ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-success-500/30 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400">
                If an account exists for <strong>{email.trim()}</strong>, a
                password reset link has been sent. Please check your inbox (and
                spam folder).
              </div>
              <Link
                to="/"
                className="flex w-full items-center justify-center rounded-xl bg-brand-500 px-4 py-3 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
              >
                Back to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="space-y-5">
                <div>
                  <Label>
                    Email <span className="text-error-500">*</span>
                  </Label>
                  <Input
                    type="email"
                    id="email"
                    name="email"
                    placeholder="Enter your registered email"
                    value={email}
                    onChange={handleChange}
                  />
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-error-500/30 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
                    {errorMsg}
                  </div>
                )}

                <div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center rounded-xl bg-brand-500 px-4 py-3 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? "Sending Reset Link..." : "Send Reset Link"}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="mt-6">
            <p className="text-center text-sm font-normal text-gray-600 dark:text-gray-400">
              Remembered your password?{" "}
              <Link
                to="/"
                className="font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
              >
                Sign In
              </Link>
            </p>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-white/50">
          © {new Date().getFullYear()} Elexoft Technologies
        </p>
      </div>
    </div>
  );
}