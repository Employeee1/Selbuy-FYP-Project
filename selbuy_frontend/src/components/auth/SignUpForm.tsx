import { useState, ChangeEvent, FormEvent } from "react";
import { Link } from "react-router";
import { EyeCloseIcon, EyeIcon } from "../../icons";
import { API_BASE } from "../../lib/api";

export default function SignUpForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [isChecked, setIsChecked] = useState(false);
  const [loading, setLoading] = useState(false);

  const [user, setUser] = useState({
    firstname: "",
    lastname: "",
    email: "",
    password: "",
    role: "buyer",
    seller_type: "individual",
  });

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setUser({
      ...user,
      [e.target.name]: e.target.value,
    });
  };
const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();

  if (!isChecked) {
    alert("Please agree to the Terms and Conditions to continue.");
    return;
  }

  const namePattern = /^[\p{L}][\p{L} .'-]*$/u;
  const first = user.firstname.trim();
  const last = user.lastname.trim();
  if (!first || !namePattern.test(first) || first.length > 40) {
    alert("Enter a valid first name (letters only, up to 40)");
    return;
  }

  if (!last || !namePattern.test(last) || last.length > 40) {
    alert("Enter a valid last name (letters only, up to 40)");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(user.email.trim())) {
    alert("Enter a valid email address, e.g. name@gmail.com");
    return;
  }

  if (user.password.length < 8 || !/[A-Za-z]/.test(user.password) || !/\d/.test(user.password)) {
    alert("Password must be at least 8 characters and contain a letter and a number");
    return;
  }

  if (new TextEncoder().encode(user.password).length > 72) {
    alert("Password must be 72 characters or fewer");
    return;
  }

  setLoading(true);

  try {
    const response = await fetch(`${API_BASE}/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: `${user.firstname.trim()} ${user.lastname.trim()}`,
        email: user.email.trim(),
        password: user.password,
        role: user.role,
        ...(user.role === "seller" ? { seller_type: user.seller_type } : {}),
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      alert(result.message || "Signup failed");
      return;
    }

    // Continue to verification even if Brevo rejected delivery so the buyer
    // can see the delivery error and retry from the verification screen.
    const verifyEmail = result.data?.email || user.email.trim();
    localStorage.setItem("verifyEmail", verifyEmail);
    if (result.emailSent === false) localStorage.setItem("verifyEmailNotice", result.message || "Email could not be sent. Please retry.");
    else localStorage.removeItem("verifyEmailNotice");
    window.location.href = "/verify-email";   // ya navigate use karo agar react-router use kar rahe ho

  } catch (error) {
    console.error("Signup Error:", error);
    alert("Unable to connect to server. Please try again.");
  } finally {
    setLoading(false);
  }
};

  return (
    <section className="auth-grid-card signup-card" aria-labelledby="signup-title">
      <img className="auth-brand-logo" src="/images/logo/L2.png" alt="Selbuy" />

      <div className="mb-5 text-center">
        <h1 id="signup-title" className="auth-title">Create your account</h1>
        <p className="auth-subtitle">Join Selbuy as a buyer or seller</p>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="auth-field-label" htmlFor="firstname">First name</label>
              <input
                className="auth-input"
                type="text"
                id="firstname"
                name="firstname"
                placeholder="First name"
                value={user.firstname}
                onChange={handleChange}
                autoComplete="given-name"
              />
            </div>
            <div>
              <label className="auth-field-label" htmlFor="lastname">Last name</label>
              <input
                className="auth-input"
                type="text"
                id="lastname"
                name="lastname"
                placeholder="Last name"
                value={user.lastname}
                onChange={handleChange}
                autoComplete="family-name"
              />
            </div>
          </div>

          <div className={user.role === "seller" ? "grid grid-cols-1 gap-4 sm:grid-cols-2" : ""}>
            <div>
              <label className="auth-field-label" htmlFor="role">Account type</label>
              <select
                id="role"
                name="role"
                value={user.role}
                onChange={handleChange}
                className="auth-input auth-select"
                required
              >
                <option value="buyer">Buyer</option>
                <option value="seller">Seller</option>
              </select>
            </div>
            {user.role === "seller" && (
              <div>
                <label className="auth-field-label" htmlFor="seller_type">Seller type</label>
                <select
                  id="seller_type"
                  name="seller_type"
                  value={user.seller_type}
                  onChange={handleChange}
                  className="auth-input auth-select"
                  required
                >
                  <option value="individual">Individual seller</option>
                  <option value="business">Business seller</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="auth-field-label" htmlFor="email">Email address</label>
            <input
              className="auth-input"
              type="email"
              id="email"
              name="email"
              placeholder="you@example.com"
              value={user.email}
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
                placeholder="8+ characters, with a letter and a number"
                type={showPassword ? "text" : "password"}
                value={user.password}
                onChange={handleChange}
                autoComplete="new-password"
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

          <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-5 text-white/80">
            <input
              type="checkbox"
              className="auth-check mt-0.5 shrink-0"
              checked={isChecked}
              onChange={(event) => setIsChecked(event.target.checked)}
            />
            <span>
              I agree to the Terms and Conditions and Privacy Policy
            </span>
          </label>

          <button type="submit" disabled={loading} className="auth-primary-button">
            {loading ? "Creating account..." : "Create account"}
          </button>
        </div>
      </form>

      <p className="mt-4 text-center text-xs auth-muted">
        Already have an account?{" "}
        <Link to="/signin" className="auth-link">
          Sign in
        </Link>
      </p>
    </section>
  );
}
