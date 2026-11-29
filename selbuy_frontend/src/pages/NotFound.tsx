import "../layout/storeSkin.css";
import { Link, useNavigate } from "react-router";
import PageMeta from "../components/common/PageMeta";

/** Shown for any URL that doesn't match a route. */
export default function NotFound() {
  const navigate = useNavigate();
  return (
    <>
      <PageMeta title="Page not found | Selbuy" description="The page you are looking for does not exist." />
      <main className="flex store-skin min-h-screen items-center justify-center bg-white dark:bg-gray-950 px-6">
        <div className="max-w-md text-center">
          <p className="bg-gradient-to-r from-indigo-600 to-cyan-500 bg-clip-text text-7xl font-extrabold text-transparent">404</p>
          <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">Page not found</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">
            The page you are looking for doesn&apos;t exist or has been moved.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/welcome"))}
              className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-gray-200 transition hover:bg-slate-50 dark:hover:bg-gray-800"
            >
              Go back
            </button>
            <Link
              to="/welcome"
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Back to store
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
