import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router";
import { roleLabel } from "../../lib/sellerType";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { DropdownItem } from "../ui/dropdown/DropdownItem";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
const ASSET_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, "");

function resolveAssetUrl(path?: string) {
  if (!path) return "";
  if (
    path.startsWith("http") ||
    path.startsWith("blob:") ||
    path.startsWith("data:")
  ) {
    return path;
  }
  return `${ASSET_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

interface StoredUser {
  _id?: string;
  id?: string;
  firstname?: string;
  firstName?: string;
  lastname?: string;
  lastName?: string;
  name?: string;
  email?: string;
  role?: string;
  seller_type?: string | null;
  profilePicture?: string;
  profilePic?: string;
  avatar?: string;
  avatarUrl?: string;
  avatar_url?: string | null;
  photo?: string;
  image?: string;
  token?: string;
}

function readStoredUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return null;
    return JSON.parse(raw) as StoredUser;
  } catch {
    return null;
  }
}

function displayName(u: StoredUser | null): string {
  if (!u) return "User";
  const full =
    `${u.firstname || u.firstName || ""} ${u.lastname || u.lastName || ""}`.trim() ||
    u.name ||
    "";
  return full || u.email || "User";
}

function initialsFrom(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U"
  );
}

function pickAvatar(u: StoredUser | null): string {
  if (!u) return "";
  return (
    u.profilePicture ||
    u.profilePic ||
    u.avatar ||
    u.avatarUrl ||
    u.avatar_url ||
    u.photo ||
    u.image ||
    ""
  );
}

export default function UserDropdown() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<StoredUser | null>(() => readStoredUser());
  const [avatarUrl, setAvatarUrl] = useState(() =>
    resolveAssetUrl(pickAvatar(readStoredUser())),
  );
  const [imgFailed, setImgFailed] = useState(false);

  const name = displayName(user);
  const initials = initialsFrom(name);
  const role = roleLabel(user) || "User";

  // ─── Logic bilkul same (touch nahi kiya) ───────────────────────────
  const loadProfileImage = useCallback(async () => {
    const stored = readStoredUser();
    setUser(stored);
    const fromUser = resolveAssetUrl(pickAvatar(stored));
    if (fromUser) {
      setAvatarUrl(fromUser);
      setImgFailed(false);
    }
    const userId = stored?._id || stored?.id;
    const token = localStorage.getItem("token") || stored?.token || "";
    // ids are Supabase UUIDs (the old check only accepted 24-character Mongo ids, so the
    // picture was never loaded and the header always showed initials)
    if (!userId || !token) return;
    try {
      const res = await axios.get(`${API_BASE_URL}/users/profile-image`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const img = res.data?.image;
      if (typeof img === "string" && img.trim()) {
        setAvatarUrl(img.startsWith("data:") ? img : resolveAssetUrl(img));
        setImgFailed(false);
      } else {
        setAvatarUrl(""); // picture removed: show initials
      }
    } catch {
      // keep existing avatar / initials
    }
  }, []);

  useEffect(() => {
    loadProfileImage();
    // refresh when the profile page uploads/removes a picture
    window.addEventListener("elexoft:user-updated", loadProfileImage);
    return () => window.removeEventListener("elexoft:user-updated", loadProfileImage);
  }, [loadProfileImage]);

  const toggle = () => setIsOpen((o) => !o);
  const close = () => setIsOpen(false);

  const handleLogout = () => {
    close();
    try {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
    } catch {
      /* ignore */
    }
    navigate("/");
  };
  // ─── End of logic ──────────────────────────────────────────────────

  return (
    <div className="relative">
      {/* Trigger - same logic, sirf thoda clean */}
      <button
        type="button"
        onClick={toggle}
        className="dropdown-toggle flex items-center gap-2.5 rounded-full p-1 pr-2.5 text-left transition hover:bg-slate-200/70 dark:hover:bg-white/10"
        aria-label="Account menu"
        aria-expanded={isOpen}
      >
        <span className="relative flex h-9 w-9 flex-shrink-0 overflow-hidden rounded-full bg-violet-600 text-xs font-semibold text-white shadow-md">
          {avatarUrl && !imgFailed ? (
            <img
              src={avatarUrl}
              alt={name}
              className="h-full w-full object-cover"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              {initials}
            </span>
          )}
        </span>

        <span className="hidden min-w-0 max-w-[130px] sm:block">
          <span className="block truncate text-sm font-medium text-slate-800 dark:text-white leading-tight">
            {name}
          </span>
          <span className="block truncate text-[11px] text-slate-500 dark:text-white/70 leading-tight">
            {role}
          </span>
        </span>

        <svg
          className={`hidden h-4 w-4 flex-shrink-0 text-white/70 transition sm:block ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown - Structure exactly like the picture */}
      <Dropdown
        isOpen={isOpen}
        onClose={close}
        className="absolute right-0 mt-3 w-[240px] rounded-2xl border border-gray-100 bg-white p-0 shadow-xl overflow-hidden dark:border-gray-800 dark:bg-gray-dark"
      >
        {/* Header: Avatar + Name + Role (screenshot style) */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-100 dark:border-gray-800">
          <span className="relative flex h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-violet-600 text-sm font-semibold text-white">
            {avatarUrl && !imgFailed ? (
              <img
                src={avatarUrl}
                alt={name}
                className="h-full w-full object-cover"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center">
                {initials}
              </span>
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900 dark:text-white/90">
              {name}
            </p>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">
              {role}
            </p>
          </div>
        </div>

        {/* Menu Items */}
        <div className="py-1.5">
          <DropdownItem
            onItemClick={close}
            tag="a"
            to="/profile"
            className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
          >
            {/* Pencil icon */}
            <svg
              className="w-[18px] h-[18px] text-gray-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
              />
            </svg>
            Edit profile
          </DropdownItem>

          <DropdownItem
            onItemClick={close}
            tag="a"
            to="/profile"
            className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
          >
            {/* Gear icon */}
            <svg
              className="w-[18px] h-[18px] text-gray-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
            Account settings
          </DropdownItem>
        </div>

        {/* Sign out */}
        <div className="border-t border-gray-100 dark:border-gray-800 py-1.5">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
          >
            <svg
              className="w-[18px] h-[18px]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
              />
            </svg>
            Sign out
          </button>
        </div>
      </Dropdown>
    </div>
  );
}