import { BIDDING_ENABLED } from "./lib/features";
import StoreShell from "./layout/StoreShell";
import { lazy, startTransition, Suspense, useEffect } from "react";
import PageLoader from "./components/common/PageLoader";
import { registerNavigate } from "./lib/navigation";
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { getSellerType } from "./lib/sellerType";

import Welcome from "./pages/Welcome";




import AppLayout from "./layout/AppLayout";
import { ScrollToTop } from "./components/common/ScrollToTop";






import IntroAnimation from "./pages/IntroAnimation";
import AdminGuard from "./admin/AdminGuard";
import { CartProvider } from "./context/CartContext";
import RoleGuard from "./components/auth/RoleGuard";
import { API_BASE } from "./lib/api";


/* Pages are code-split: each one loads only when first visited (and common store pages are
   prefetched in the background right after the first paint). */
const SignIn = lazy(() => import("./pages/AuthPages/SignIn"));
const SignUp = lazy(() => import("./pages/AuthPages/SignUp"));
const UserProfiles = lazy(() => import("./pages/UserProfiles"));
const ForgotPassword = lazy(() => import("./components/auth/ForgotPassword"));
const ResetPassword = lazy(() => import("./components/auth/ResetPassword"));
const VerifyOTP = lazy(() => import("./components/auth/VerifyOTP"));
const SellerDashboard = lazy(() => import("./seller/Dashboard"));
const SellerAnalytics = lazy(() => import("./seller/SellerAnalytics"));
const SellerEarnings = lazy(() => import("./seller/SellerEarnings"));
const BuyerDashboard = lazy(() => import("./buyer/Dashboard"));
const AdminDashboard = lazy(() => import("./admin/Dashboard"));
const Products = lazy(() => import("./seller/Products"));
const Orders = lazy(() => import("./seller/Orders"));
const Bids = lazy(() => import("./seller/Bids"));
const ComingSoon = lazy(() => import("./seller/ComingSoon"));
const UserManagement = lazy(() => import("./admin/UserManagement"));
const AdminWorkspace = lazy(() => import("./admin/AdminWorkspace"));
const AdminProducts = lazy(() => import("./admin/AdminProducts"));
const AdminOrders = lazy(() => import("./admin/AdminOrders"));
const AdminPayments = lazy(() => import("./admin/AdminPayments"));
const AdminAnalytics = lazy(() => import("./admin/AdminAnalytics"));
const SiteSettings = lazy(() => import("./admin/SiteSettings"));
const CartPage = lazy(() => import("./pages/CartPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage"));
const BuyerBrowse = lazy(() => import("./buyer/BuyerBrowse"));
const BuyerWishlist = lazy(() => import("./buyer/BuyerWishlist"));
const BuyerOrders = lazy(() => import("./buyer/BuyerOrders"));
const BuyerBids = lazy(() => import("./buyer/BuyerBids"));
const BuyerWallet = lazy(() => import("./buyer/BuyerWallet"));
const KanbanBoardPage = lazy(() => import("./pages/KanbanBoardPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const PUBLIC_AUTH_PATHS = new Set([
  "/signin",
  "/signup",
  "/verify-otp",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

const SESSION_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const lastValidation = { token: "", at: 0 };

/** Lets non-component code (appNavigate) use client-side routing instead of full reloads. */
function NavigationBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    registerNavigate((to, opts) => startTransition(() => { navigate(to, opts); }));
    return () => registerNavigate(null);
  }, [navigate]);
  return null;
}

/** Download the most-used store pages in the background once the first page has painted. */
function usePrefetchPages() {
  useEffect(() => {
    const load = () => {
      void import("./pages/ProductDetailPage");
      void import("./pages/CartPage");
      void import("./pages/CheckoutPage");
      void import("./buyer/BuyerWishlist");
      void import("./buyer/BuyerOrders");
      void import("./pages/UserProfiles");
      void import("./buyer/Dashboard");
      void import("./pages/AuthPages/SignIn");
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(load);
    else setTimeout(load, 1500);
  }, []);
}

function SessionValidator() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token || PUBLIC_AUTH_PATHS.has(location.pathname)) return;
    // Validate at most once every few minutes (not on every page change) so navigation stays instant.
    const now = Date.now();
    if (lastValidation.token === token && now - lastValidation.at < SESSION_CHECK_INTERVAL_MS) return;
    lastValidation.token = token;
    lastValidation.at = now;

    // Not cancelled on page change: it is a background sync and must still finish (and catch an
    // expired session) even if the user has already moved to another page.
    const next = `${location.pathname}${location.search}${location.hash}`;
    fetch(`${API_BASE}/users/profile`, {
      credentials: "include",
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (response.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          navigate(`/signin?reason=session-expired&next=${encodeURIComponent(next)}`, {
            replace: true,
          });
          return;
        }
        if (!response.ok) return;
        const profile = await response.json().catch(() => null);
        const serverUser = profile?.data;
        if (!serverUser) return;
        const permissionResponse = await fetch(`${API_BASE}/users/permissions/me`, {
          credentials: "include",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null);
        const permissionPayload = permissionResponse?.ok
          ? await permissionResponse.json().catch(() => null)
          : null;
        let cached: Record<string, unknown> = {};
        try { cached = JSON.parse(localStorage.getItem("user") || "{}"); } catch { /* replace invalid cache */ }
        const nextUser = {
          ...cached,
          ...serverUser,
          permissions: permissionPayload?.permissions || serverUser.permissions || cached.permissions || {},
        };
        localStorage.setItem("user", JSON.stringify(nextUser));
        window.dispatchEvent(new Event("elexoft:user-updated"));
      })
      .catch((error) => {
        lastValidation.at = 0; // retry on the next page change
        console.warn("Could not validate the saved session:", error);
      });
  }, [location.pathname, location.search, location.hash, navigate]);

  return null;
}

/** Dashboard, analytics and earnings are for business sellers; individual sellers go to their listings. */
function BusinessSellerOnly() {
  return getSellerType() === "business" ? <Outlet /> : <Navigate to="/seller/products" replace />;
}

/** Bidding and chat are for individual sellers; business sellers go to their dashboard. */
function IndividualSellerOnly() {
  return getSellerType() === "individual" ? <Outlet /> : <Navigate to="/seller/dashboard" replace />;
}


function ProfileRoute() {
  let role = "";
  try {
    role = String(JSON.parse(localStorage.getItem("user") || "null")?.role || "").toLowerCase();
  } catch {
    role = "";
  }
  if (role === "seller") return <Navigate to="/seller/settings" replace />;
  return (
    <StoreShell title="My Profile">
      <UserProfiles />
    </StoreShell>
  );
}

export default function App() {
  usePrefetchPages();
  return (
    <>
      <Router>
        <ScrollToTop />
        <NavigationBridge />
        <SessionValidator />
        <CartProvider>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Dashboard Layout */}
            <Route element={<AppLayout />}>
            <Route element={<AdminGuard />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/users-managements" element={<UserManagement />} />
              <Route path="/admin/products" element={<AdminProducts />} />
              <Route path="/admin/products/pending" element={<AdminProducts />} />
              <Route path="/admin/settings" element={<SiteSettings />} />
              <Route path="/admin/categories" element={<Navigate to="/admin/analytics" replace />} />
              <Route path="/admin/orders" element={<AdminOrders />} />
              <Route path="/admin/orders/pending" element={<Navigate to="/admin/orders?status=pending" replace />} />
              <Route path="/admin/bidding" element={BIDDING_ENABLED ? <AdminWorkspace /> : <Navigate to="/admin/dashboard" replace />} />
              <Route path="/admin/payments" element={<AdminPayments />} />
              <Route path="/admin/analytics" element={<AdminAnalytics />} />
              {/* raw activity logs / notification log pages were retired from the admin panel */}
              <Route path="/admin/reports" element={<Navigate to="/admin/analytics" replace />} />
              <Route path="/admin/notifications" element={<Navigate to="/admin/dashboard" replace />} />
            </Route>
            <Route element={<RoleGuard roles={["admin", "staff"]} permission="board.view" />}>
              <Route path="/board" element={<KanbanBoardPage />} />
            </Route>
          

            {/* Others Page */}
            

          

       
             
            <Route element={<RoleGuard roles={["seller"]} permission="dashboard.view" />}>
              <Route element={<BusinessSellerOnly />}>
                <Route path="/seller/dashboard" element={<SellerDashboard />} />
              </Route>
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="products.add" />}>
              <Route path="/seller/add-product" element={<Products />} />
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="products.view" />}>
              <Route path="/seller/products" element={<Products />} />
            </Route>
            {/* Bidding and chat are individual-seller features; until Phase 2 they show "Coming soon" */}
            <Route element={<RoleGuard roles={["seller"]} permission={BIDDING_ENABLED ? "bidding.view" : undefined} />}>
              <Route element={<IndividualSellerOnly />}>
                <Route path="/seller/bidding" element={BIDDING_ENABLED ? <Bids /> : <ComingSoon feature="bidding" />} />
                <Route path="/seller/chat" element={<ComingSoon feature="chat" />} />
                <Route path="/seller/wallet" element={<ComingSoon feature="wallet" />} />
              </Route>
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="orders.view" />}>
              <Route path="/seller/orders" element={<Orders />} />
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="analytics.view" />}>
              <Route element={<BusinessSellerOnly />}>
                <Route path="/seller/analytics" element={<SellerAnalytics />} />
              </Route>
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="earnings.view" />}>
              <Route element={<BusinessSellerOnly />}>
                <Route path="/seller/earnings" element={<SellerEarnings />} />
              </Route>
            </Route>
            <Route element={<RoleGuard roles={["seller"]} permission="settings.view" />}>
              <Route path="/seller/settings" element={<UserProfiles />} />
            </Route>

          </Route>

             
               {/* Landing Page */}
         <Route path="/" element={<IntroAnimation />} />
         <Route path="/welcome" element={<Welcome />} />

          {/* Wishlist is a standalone store page too (no buyer panel), buyer-only */}
          <Route element={<RoleGuard roles={["buyer"]} permission="wishlist.view" />}>
            <Route path="/buyer/wishlist" element={<StoreShell title="My Wishlist"><BuyerWishlist /></StoreShell>} />
          </Route>

          {/* Profile: buyers get a standalone store page, sellers keep their panel (/seller/settings) */}
          <Route element={<RoleGuard roles={["buyer", "seller"]} permission="profile.view" />}>
            <Route path="/profile" element={<ProfileRoute />} />
          </Route>

          {/* My Account: standalone store page too, so it keeps the Welcome page look */}
          <Route element={<RoleGuard roles={["buyer"]} permission="dashboard.view" />}>
            <Route path="/buyer/dashboard" element={<StoreShell title="My Account"><BuyerDashboard /></StoreShell>} />
          </Route>

          {/* My Orders: standalone store page as well, buyer-only */}
          <Route element={<RoleGuard roles={["buyer"]} permission="orders.view" />}>
            <Route path="/buyer/orders" element={<StoreShell title="My Orders" bare><BuyerOrders /></StoreShell>} />
          </Route>

          {/* Rest of the buyer side: standalone store pages in the Welcome page look (no buyer panel) */}
          <Route element={<RoleGuard roles={["buyer"]} permission="marketplace.view" />}>
            <Route path="/buyer/browse" element={<StoreShell title="Browse" bare><BuyerBrowse /></StoreShell>} />
          </Route>
          <Route element={<RoleGuard roles={["buyer"]} permission="bidding.view" />}>
            <Route path="/buyer/bids" element={BIDDING_ENABLED ? <StoreShell title="My Bids" bare><BuyerBids /></StoreShell> : <Navigate to="/buyer/dashboard" replace />} />
          </Route>
          <Route element={<RoleGuard roles={["buyer"]} permission="wallet.view" />}>
            <Route path="/buyer/wallet" element={<StoreShell title="Purchases & Payments" bare><BuyerWallet /></StoreShell>} />
            <Route path="/buyer/my-wallet" element={<StoreShell title="Wallet"><ComingSoon feature="buyer-wallet" /></StoreShell>} />
          </Route>
          {/* Cart and product page bring their own store header */}
          <Route element={<RoleGuard roles={["buyer"]} permission="marketplace.view" allowGuest />}>
            <Route path="/cart" element={<CartPage />} />
          </Route>
          <Route path="/product/:id" element={<ProductDetailPage />} />

          {/* Checkout is a standalone store page (no buyer panel), still buyer-only */}
          <Route element={<RoleGuard roles={["buyer"]} permission="orders.view" />}>
            <Route path="/checkout" element={<CheckoutPage />} />
          </Route>

          {/* Auth Layout */}
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-otp" element={<VerifyOTP />} />
          <Route path="/verify-email" element={<VerifyOTP />} />

          {/* Any unknown URL */}
          <Route path="*" element={<NotFound />} />
        

        </Routes>
        </Suspense>
        </CartProvider>
      </Router>
    </>
  );
}
