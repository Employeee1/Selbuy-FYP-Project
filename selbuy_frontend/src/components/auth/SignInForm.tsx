import { useState, ChangeEvent, FormEvent } from "react";
import { Link } from "react-router";
import { EyeCloseIcon, EyeIcon } from "../../icons";
import { API_BASE } from "../../lib/api";
import { trackRecommendationSignal } from "../../lib/recommendationSignals";
import { mergeAnonymousHistory } from "../../utils/anonymousId";

export default function SignInForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [isChecked, setIsChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sessionNotice] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reason") === "session-expired")
      return "Your saved session is no longer valid. Please sign in again. If your account was lost during the database reset, create a new account first.";
    if (params.get("verified") === "1") return "Your email is verified. Sign in to continue.";
    return "";
  });

  const [credentials, setCredentials] = useState({
    email: "",
    password: "",
  });

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    setCredentials({
      ...credentials,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!credentials.email.trim()) {
      alert("Please enter your email");
      return;
    }
    if (!credentials.password) {
      alert("Please enter your password");
      return;
    }

    setLoading(true);

    try {
      const guestId = localStorage.getItem("selbuy_guest_id");
      const response = await fetch(`${API_BASE}/users/login`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(guestId ? { "x-guest-id": guestId } : {}),
        },
        body: JSON.stringify({
          email: credentials.email.trim(),
          password: credentials.password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        alert(result.message || "Login failed");
        return;
      }

      const authUser = result.data || result.user;
      const token = authUser?.token;
      if (!authUser || typeof token !== "string" || !token.trim()) {
        alert("The server did not return a valid sign-in session. Please retry.");
        return;
      }
      result.data = authUser;
      if (result.guestMergeWarning) {
        window.alert(result.guestMergeWarning);
      }

      // ========== Save user + token ==========
      localStorage.setItem("user", JSON.stringify(result.data));

      localStorage.setItem("token", token);
      if (!result.guestMergeWarning) {
        const historyMerged = await mergeAnonymousHistory();
        if (historyMerged) localStorage.removeItem("selbuy_guest_id");
      }
      // ======================================

      // ========== PENDING PRODUCT FLOW ==========
      const pendingProductId = localStorage.getItem("pendingProductId");
      const pendingAction = localStorage.getItem("pendingAction");

      // Clear pending data
      localStorage.removeItem("pendingProductId");
      localStorage.removeItem("pendingAction");

      if (pendingProductId) {
        if (pendingAction === "bid") {
          if (result.data.role !== "buyer") {
            window.alert("Please sign in with a buyer account to place a bid.");
            window.location.href = result.data.role === "seller" ? "/seller/dashboard" : "/admin/dashboard";
            return;
          }
          window.location.href = `/product/${pendingProductId}`;
          return;
        }
        if (["add_to_cart", "buy_now", "buy_now_existing"].includes(pendingAction || "")) {
          if (result.data.role !== "buyer") {
            window.alert("Please sign in with a buyer account to purchase products.");
            window.location.href = result.data.role === "seller" ? "/seller/dashboard" : "/admin/dashboard";
            return;
          }
          if (pendingAction === "add_to_cart") {
            try {
              const cartResponse = await fetch(`${API_BASE}/cart`, {
                method: "POST",
                credentials: "include",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  product_id: pendingProductId,
                  quantity: 1,
                }),
              });
              const cartResult = await cartResponse.json();
              if (!cartResponse.ok || !cartResult.success) {
                throw new Error(cartResult.message || "Unable to add the product to your cart");
              }
              void trackRecommendationSignal("add_to_cart", pendingProductId);
            } catch (err) {
              console.error("Auto add to cart failed:", err);
              window.alert(err instanceof Error ? err.message : "Unable to add the product to your cart.");
              window.location.href = "/cart";
              return;
            }
          }
          window.location.href = (pendingAction || "").startsWith("buy_now")
            ? `/checkout?mode=buy-now&productId=${encodeURIComponent(pendingProductId)}`
            : "/cart";
          return;
        } else {
          // Buy Now → Buyer Dashboard with product
          window.location.href = `/product/${pendingProductId}`;
          return;
        }
      }
      // ==========================================

      const nextPath = new URLSearchParams(window.location.search).get("next");
      if (
        result.data.role === "buyer" &&
        nextPath?.startsWith("/") &&
        !nextPath.startsWith("//")
      ) {
        window.location.href = nextPath;
        return;
      }

      // Normal role-based redirect
      const role = result.data.role;

      if (role === "admin") {
        window.location.href = "/admin/dashboard";
      } else if (role === "seller") {
        window.location.href = "/seller/dashboard";
      } else {
        // buyer: back to the store (like Daraz/Amazon). The dashboard is under "My Account".
        window.location.href = "/welcome";
      }
    } catch (error) {
      console.error("Login Error:", error);
      alert("Unable to connect to server. Please make sure backend is running.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="auth-grid-card" aria-labelledby="signin-title">
      <img className="auth-brand-logo" src="/images/logo/L2.png" alt="Selbuy" />

      <div className="mb-6 text-center">
        <h1 id="signin-title" className="auth-title">Welcome back</h1>
        <p className="auth-subtitle">Sign in to continue to your Selbuy account</p>
        {sessionNotice && (
          <p role="alert" className="auth-notice">
            {sessionNotice}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <div className="space-y-4">
          <div>
            <label className="auth-field-label" htmlFor="email">Email address</label>
            <input
              className="auth-input"
              type="email"
              id="email"
              name="email"
              placeholder="you@example.com"
              value={credentials.email}
              onChange={handleChange}
              autoComplete="email"
            />
          </div>

          <div>
            <label className="auth-field-label" htmlFor="password">Password</label>
            <div className="relative">
              <input
                className="auth-input"
                id="password"
                name="password"
                placeholder="Enter your password"
                type={showPassword ? "text" : "password"}
                value={credentials.password}
                onChange={handleChange}
                autoComplete="current-password"
                style={{ paddingRight: 48 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="auth-password-eye"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeIcon className="size-5 fill-gray-500" />
                ) : (
                  <EyeCloseIcon className="size-5 fill-gray-500" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-white/85">
              <input
                type="checkbox"
                className="auth-check"
                checked={isChecked}
                onChange={(event) => setIsChecked(event.target.checked)}
              />
              Remember me
            </label>
            <Link to="/forgot-password" className="auth-link">
              Forgot password?
            </Link>
          </div>

          <button type="submit" disabled={loading} className="auth-primary-button">
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </div>
      </form>

      <p className="mt-5 text-center text-xs auth-muted">
        New to Selbuy?{" "}
        <Link to="/signup" className="auth-link">
          Create an account
        </Link>
      </p>
    </section>
  );
}
