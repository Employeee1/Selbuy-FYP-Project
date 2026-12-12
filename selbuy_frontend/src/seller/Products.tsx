import { BIDDING_ENABLED } from "../lib/features";
import { displayCondition, USED_CONDITIONS } from "../lib/condition";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { CATEGORY_NAMES } from "../lib/categories";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { API_BASE } from "../lib/api";
import LoadingState, { Spinner } from "../components/common/LoadingState";
import { connectRealtime } from "../lib/realtime";
import ModalShell from "../components/common/ModalShell";

/** Condition to preselect in the listing form: business = New; individual = the saved grade, else Used. */
function editCondition(saved: string | null | undefined, sellerType: string): string {
  if (sellerType === "business") return "New";
  const value = String(saved || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  return USED_CONDITIONS.some((c) => c.value === value) ? value : "used";
}

/* ============================================================================
   TYPES — match backend ProductControllers + products table
   ============================================================================ */

interface Product {
  id: string;
  title: string;
  description: string;
  price: number;
  old_price?: number | null;
  category: string;
  condition: string;
  location: string;
  images: string[];
  status: string;
  rejection_reason?: string | null;
  views: number;
  rating?: number;
  is_auction: boolean;
  auction_end?: string | null;
  stock?: number;
  seller_id: string;
  created_at: string;
  updated_at?: string;
}

interface Filters {
  category: string;
  status: string;
  location: string;
  is_auction: string;
  minPrice: string;
  maxPrice: string;
}

const API = axios.create({
  baseURL: `${API_BASE}/products`,
});

// Attach token if available
API.interceptors.request.use((config) => {
  try {
    const stored = localStorage.getItem("user");
    if (stored) {
      const user = JSON.parse(stored);
      const token = localStorage.getItem("token") || user.token || user.accessToken || user.access_token;
      if (token) config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {}
  return config;
});

function getSellerId(): string | null {
  try {
    const stored = localStorage.getItem("user");
    if (!stored) return null;
    const user = JSON.parse(stored);
    return user.id || user._id || user.user_id || null;
  } catch {
    return null;
  }
}

function getSellerType(): "individual" | "business" {
  try {
    const stored = localStorage.getItem("user");
    const sellerType = stored ? JSON.parse(stored).seller_type : null;
    return sellerType === "business" ? "business" : "individual";
  } catch {
    return "individual";
  }
}

function toLocalDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/* ============================================================================
   STYLES
   ============================================================================ */

const STATUS_STYLES: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  draft: "bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300",
  sold: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400",
  inactive: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400",
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
};

const CATEGORIES = CATEGORY_NAMES;

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatDate(dateStr: string) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/* ============================================================================
   TOAST
   ============================================================================ */

function Toasts({ toasts }: { toasts: { id: string; message: string; type?: "ok" | "err" }[] }) {
  return (
    <div className="fixed bottom-5 right-5 z-[99999] flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded-xl px-4 py-3 text-sm text-white shadow-xl ${
            t.type === "err" ? "bg-red-600" : "bg-gray-900 dark:bg-white dark:text-gray-900"
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
   ADD / EDIT MODAL
   ============================================================================ */

function ProductModal({
  product,
  sellerId,
  sellerType,
  onClose,
  onSaved,
}: {
  product: Product | null;
  sellerId: string;
  sellerType: "individual" | "business";
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!product;
  const [loading, setLoading] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    title: product?.title || "",
    description: product?.description || "",
    price: product?.price?.toString() || "",
    old_price: product?.old_price?.toString() || "",
    // old listings may still carry a retired category name: make the seller choose a current one
    category: product?.category && CATEGORY_NAMES.includes(product.category) ? product.category : "",
    condition: editCondition(product?.condition, sellerType),
    location: product?.location || "",
    images: (product?.images || []) as string[],
    is_auction: product?.is_auction || false,
    auction_end: toLocalDateTime(product?.auction_end),
    stock: String(product?.stock ?? 1),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate() {
    const e: Record<string, string> = {};
    const title = form.title.trim();
    const price = Number(form.price);
    if (title.length < 3 || title.length > 120) e.title = "Title must be 3 to 120 characters";
    if ((form.description || "").length > 5000) e.description = "Description must be 5000 characters or fewer";
    if (!form.category.trim()) e.category = "Choose a category";
    if (!form.price || !Number.isFinite(price) || price <= 0) e.price = "Enter a price greater than 0";
    else if (price > 100_000_000) e.price = "Price can be at most Rs. 100,000,000";
    if (sellerType === "business" && form.old_price && !form.is_auction) {
      const oldPrice = Number(form.old_price);
      if (!Number.isFinite(oldPrice) || oldPrice <= price) e.old_price = "Original price must be higher than the selling price";
    }
    if (form.images.length === 0) e.images = "Upload at least one product image";
    const stock = Number(form.stock);
    if (!form.is_auction && (!Number.isInteger(stock) || stock < 1 || stock > 100000)) {
      e.stock = "Stock must be a whole number from 1 to 100,000";
    }
    if (form.is_auction) {
      const end = form.auction_end ? new Date(form.auction_end).getTime() : NaN;
      const changed = !product?.auction_end || new Date(product.auction_end).getTime() !== end;
      if (Number.isNaN(end)) e.auction_end = "Choose the auction closing time";
      else if (changed && end < Date.now() + 60 * 60 * 1000) e.auction_end = "Auction must end at least 1 hour from now";
      else if (end > Date.now() + 30 * 86_400_000) e.auction_end = "Auction can run for at most 30 days";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  // Upload images to Supabase Storage and keep public URLs in the product record.
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const selected = Array.from(files);
    e.target.value = "";
    if (!selected.length) return;
    if (selected.some((file) => file.size > 5 * 1024 * 1024)) {
      setErrors((prev) => ({ ...prev, images: "Each image must be 5 MB or smaller" }));
      return;
    }
    if (form.images.length + selected.length > 8) {
      setErrors((prev) => ({ ...prev, images: "You can add up to 8 images" }));
      return;
    }
    setUploadingImages(true);
    setErrors((prev) => ({ ...prev, images: "" }));
    try {
      const body = new FormData();
      selected.forEach((file) => body.append("images", file));
      const response = await API.post("/images", body);
      if (!response.data?.success || !Array.isArray(response.data.data)) {
        throw new Error(response.data?.message || "Unable to upload images");
      }
      setForm((prev) => ({ ...prev, images: [...prev.images, ...response.data.data] }));
    } catch (error: any) {
      setErrors((prev) => ({
        ...prev,
        images: error?.response?.data?.message || error.message || "Image upload failed",
      }));
    } finally {
      setUploadingImages(false);
    }
  };

  const removeImage = (index: number) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploadingImages || !validate()) return;
    setLoading(true);

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      // Individual sellers have no "old price" (it is for business discounts).
      old_price: sellerType === "business" && form.old_price ? Number(form.old_price) : null,
      category: form.category,
      condition: form.condition,
      location: form.location.trim(),
      images: form.images, // array of data URLs or existing URLs
      is_auction: form.is_auction,
      auction_end: form.is_auction ? new Date(form.auction_end).toISOString() : null,
      stock: form.is_auction ? 1 : Number(form.stock),
      seller_id: sellerId,
    };

    try {
      if (isEdit && product) {
        await API.put(`/${product.id}`, payload);
      } else {
        await API.post("/", payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err.message || "Failed to save";
      setErrors({ submit: msg });
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      ariaLabelledBy="product-modal-title"
      initialFocusRef={titleInputRef}
      contentClassName="max-w-5xl"
    >
      <div className="flex max-h-[min(92dvh,860px)] flex-col overflow-hidden rounded-2xl border border-white/60 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        <div className="flex flex-shrink-0 items-center justify-between border-b border-gray-100 bg-gradient-to-r from-[#050B14] via-[#0B192C] to-[#102A43] px-5 py-4 sm:px-7 dark:border-gray-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">
              Seller workspace
            </p>
            <h2 id="product-modal-title" className="mt-1 text-lg font-bold text-white">
              {isEdit ? "Edit product" : "Add a product"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
            aria-label="Close product form"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Add clear details and photos so buyers can find and trust your listing.
            </p>
            {errors.submit && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:text-red-400 dark:bg-red-500/10">
                {errors.submit}
              </div>
            )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Title *</label>
              <input
                ref={titleInputRef}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className={`h-11 w-full rounded-xl border bg-gray-50 px-3.5 text-sm outline-none transition focus:border-indigo-400 focus:bg-white dark:focus:bg-gray-800 focus:ring-4 focus:ring-indigo-500/10 dark:bg-gray-800 dark:text-white ${
                  errors.title ? "border-red-400" : "border-gray-200 dark:border-gray-700"
                }`}
                placeholder="Product title"
              />
              {errors.title && <p className="mt-1 text-xs text-red-500">{errors.title}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Price (PKR) *</label>
              <input
                type="number"
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                className={`h-11 w-full rounded-xl border bg-gray-50 px-3.5 text-sm outline-none transition focus:border-indigo-400 focus:bg-white dark:focus:bg-gray-800 focus:ring-4 focus:ring-indigo-500/10 dark:bg-gray-800 dark:text-white ${
                  errors.price ? "border-red-400" : "border-gray-200 dark:border-gray-700"
                }`}
                placeholder="0"
              />
              {errors.price && <p className="mt-1 text-xs text-red-500">{errors.price}</p>}
            </div>

            {sellerType === "business" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Old Price (optional)</label>
                <input
                  type="number"
                  value={form.old_price}
                  onChange={(e) => setForm((f) => ({ ...f, old_price: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  placeholder="0"
                />
                {errors.old_price && <p className="mt-1 text-xs text-red-500">{errors.old_price}</p>}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                <option value="" disabled>Choose a category</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {errors.category && <p className="mt-1 text-xs text-red-500">{errors.category}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Condition</label>
              {sellerType === "business" ? (
                <input
                  value="New"
                  readOnly
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-100 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              ) : (
                <select
                  value={form.condition}
                  onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                >
                  {USED_CONDITIONS.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              )}
            </div>

            {sellerType === "business" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Available stock *</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                {errors.stock && <p className="mt-1 text-xs text-red-500">{errors.stock}</p>}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Location</label>
              <input
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                placeholder="e.g. Lahore, Karachi"
              />
            </div>

            {/* Images — PC se select (same as SellerDashboard) */}
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                Product Images *
              </label>

              {/* Previews */}
              {form.images.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-3">
                  {form.images.map((img, idx) => (
                    <div key={idx} className="relative group">
                      <img
                        src={img}
                        alt={`Preview ${idx + 1}`}
                        className="h-20 w-20 rounded-xl object-cover border border-gray-200 dark:border-gray-600"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-xs text-white opacity-0 transition group-hover:opacity-100"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Upload button */}
              <button
                type="button"
                disabled={uploadingImages || form.images.length >= 8}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 py-3 text-sm text-gray-500 dark:text-gray-400 transition hover:border-indigo-500 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                Click to upload images from PC
              </button>
              {uploadingImages && <p className="mt-2 text-xs text-indigo-600 dark:text-indigo-400">Uploading images…</p>}
              {errors.images && <p className="mt-2 text-xs text-red-500">{errors.images}</p>}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={handleImageUpload}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Description</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                rows={3}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                placeholder="Product description..."
              />
              {errors.description && <p className="mt-1 text-xs text-red-500">{errors.description}</p>}
            </div>

            {BIDDING_ENABLED && sellerType === "individual" && (
              <>
                <div className="sm:col-span-2 flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="is_auction"
                    checked={form.is_auction}
                    onChange={(e) => setForm((f) => ({ ...f, is_auction: e.target.checked }))}
                    className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 dark:text-indigo-400"
                  />
                  <label htmlFor="is_auction" className="text-sm text-gray-700 dark:text-gray-300">
                    This is an auction listing
                  </label>
                </div>
                {form.is_auction && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Auction closes *</label>
                    <input
                      type="datetime-local"
                      value={form.auction_end}
                      onChange={(e) => setForm((f) => ({ ...f, auction_end: e.target.value }))}
                      className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                    {errors.auction_end && <p className="mt-1 text-xs text-red-500">{errors.auction_end}</p>}
                  </div>
                )}
              </>
            )}
            </div>
          </div>
          <ListingPreview form={form} sellerType={sellerType} />
          </div>
          </div>
          <div className="flex flex-shrink-0 justify-end gap-2 border-t border-gray-100 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-900 sm:px-7">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:text-gray-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || uploadingImages}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? "Saving..." : isEdit ? "Save Changes" : "Add Product"}
            </button>
          </div>
        </form>
      </div>
    </ModalShell>
  );
}

/* ============================================================================
   LIVE PREVIEW: how the listing will look to buyers, updated as the seller types
   ============================================================================ */

function ListingPreview({
  form,
  sellerType,
}: {
  form: {
    title: string;
    description: string;
    price: string;
    old_price: string;
    category: string;
    condition: string;
    location: string;
    images: string[];
    is_auction: boolean;
    auction_end: string;
    stock: string;
  };
  sellerType: "individual" | "business";
}) {
  const [active, setActive] = useState(0);
  const image = form.images[Math.min(active, form.images.length - 1)] || "";
  const price = Number(form.price);
  const oldPrice = Number(form.old_price);
  const hasPrice = form.price !== "" && Number.isFinite(price) && price > 0;
  const showOld = sellerType === "business" && !form.is_auction && hasPrice && Number.isFinite(oldPrice) && oldPrice > price;
  const discount = showOld ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
  const condition = sellerType === "business" ? "New" : displayCondition(form.condition);
  const stock = Number(form.stock);

  return (
    <aside className="lg:sticky lg:top-0 lg:self-start">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Live preview</p>
        <p className="text-[11px] text-gray-400 dark:text-gray-500">What buyers will see</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="relative aspect-square bg-gray-100 dark:bg-gray-900">
          {image ? (
            <img src={image} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-400 dark:text-gray-500">
              <svg className="h-10 w-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="text-xs">Your first photo appears here</span>
            </div>
          )}
          <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
            {condition && (
              <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-gray-800 shadow-sm">{condition}</span>
            )}
            {form.is_auction && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">Auction</span>
            )}
          </div>
          {discount > 0 && (
            <span className="absolute right-2 top-2 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">-{discount}%</span>
          )}
        </div>

        {form.images.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto border-b border-gray-100 p-2 dark:border-gray-700">
            {form.images.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActive(idx)}
                className={`h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 ${idx === active ? "border-indigo-500" : "border-transparent"}`}
                aria-label={`Show photo ${idx + 1}`}
              >
                <img src={img} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2 p-4">
          {form.category && (
            <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-600 dark:text-indigo-400">{form.category}</p>
          )}
          <h3 className={`line-clamp-2 font-semibold ${form.title.trim() ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-500"}`}>
            {form.title.trim() || "Your product title"}
          </h3>
          <div className="flex items-baseline gap-2">
            <span className={`text-lg font-bold ${hasPrice ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-500"}`}>
              {formatCurrency(hasPrice ? price : 0)}
            </span>
            {showOld && <span className="text-sm text-gray-400 line-through">{formatCurrency(oldPrice)}</span>}
            {form.is_auction && hasPrice && <span className="text-xs text-gray-500 dark:text-gray-400">starting bid</span>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
            <span>{form.location.trim() || "Location not set"}</span>
            {sellerType === "business" && !form.is_auction && Number.isInteger(stock) && stock > 0 && (
              <span>{stock} in stock</span>
            )}
          </div>
          {form.description.trim() && (
            <p className="line-clamp-3 border-t border-gray-100 pt-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">
              {form.description.trim()}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}

/** Stock shown to business sellers: the count, flagged red when one item (or none) is left. */
function StockLabel({ product }: { product: Product }) {
  if (product.is_auction) return <span className="text-gray-400 dark:text-gray-500">—</span>;
  const stock = Number(product.stock ?? 1);
  if (stock <= 0) return <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">Out of stock</span>;
  if (stock === 1) return <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">1 · last item</span>;
  return <span className="text-gray-600 dark:text-gray-300">{stock} in stock</span>;
}

/* ============================================================================
   MAIN PAGE
   ============================================================================ */

export default function Products() {
  const location = useLocation();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({
    category: "",
    status: "",
    location: "",
    is_auction: "",
    minPrice: "",
    maxPrice: "",
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modalProduct, setModalProduct] = useState<Product | null | "new">(null);
  const [toasts, setToasts] = useState<{ id: string; message: string; type?: "ok" | "err" }[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sellerId, setSellerId] = useState<string | null>(null);
  const [sellerType, setSellerType] = useState<"individual" | "business">("individual");
  // ?stock=low (from the dashboard's "Restock" alert): show only listings on their last item
  const lowStockOnly = new URLSearchParams(location.search).get("stock") === "low";

  const pushToast = (message: string, type: "ok" | "err" = "ok") => {
    const id = String(Date.now());
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  };

  // Load seller id
  useEffect(() => {
    setSellerId(getSellerId());
    setSellerType(getSellerType());
  }, []);

  useEffect(() => {
    if (location.pathname === "/seller/add-product") setModalProduct("new");
  }, [location.pathname]);

  const closeProductModal = useCallback(() => {
    setModalProduct(null);
    if (location.pathname === "/seller/add-product") {
      navigate("/seller/products", { replace: true });
    }
  }, [location.pathname, navigate]);

  // Fetch products from backend
  // silent = refresh in the background without the loading screen (used for live updates)
  const fetchProducts = useCallback(async (silent = false) => {
    const sid = getSellerId();
    if (!sid) {
      setLoading(false);
      pushToast("Please login as seller", "err");
      return;
    }
    if (!silent) setLoading(true);
    try {
      const { data } = await API.get(`/seller/${sid}`);
      setProducts(data.data || []);
    } catch (err: any) {
      console.error(err);
      if (!silent) {
        pushToast(err?.response?.data?.message || "Failed to load products", "err");
        setProducts([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Live updates: the server sends a change for every active product in the marketplace
  // (including each view-count bump), so react only to this seller's own listings,
  // wait for a burst of changes to settle, and refresh without the loading screen.
  const productIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    productIdsRef.current = new Set(products.map((p) => String(p.id)));
  }, [products]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const disconnect = connectRealtime((event) => {
      if (event.type !== "products") return;
      const row = (event.data || {}) as { id?: string; seller_id?: string };
      const mine = row.seller_id
        ? String(row.seller_id) === String(getSellerId())
        : productIdsRef.current.has(String(row.id));
      if (!mine) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void fetchProducts(true), 800);
    });
    return () => {
      if (timer) clearTimeout(timer);
      disconnect();
    };
  }, [fetchProducts]);

  // Client-side filters (search + filters panel)
  const filteredProducts = useMemo(() => {
    let list = [...products];

    // Same rule as the dashboard alert: active, fixed-price, one item (or none) left.
    if (lowStockOnly) {
      list = list.filter((p) => p.status === "active" && !p.is_auction && Number(p.stock ?? 1) <= 1);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (p) =>
          p.title?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q) ||
          p.location?.toLowerCase().includes(q)
      );
    }
    if (filters.category) list = list.filter((p) => p.category === filters.category);
    if (filters.status) list = list.filter((p) => p.status === filters.status);
    if (filters.location) {
      list = list.filter((p) =>
        p.location?.toLowerCase().includes(filters.location.toLowerCase())
      );
    }
    if (filters.is_auction === "true") list = list.filter((p) => p.is_auction === true);
    if (filters.is_auction === "false") list = list.filter((p) => p.is_auction === false);
    if (filters.minPrice) list = list.filter((p) => Number(p.price) >= Number(filters.minPrice));
    if (filters.maxPrice) list = list.filter((p) => Number(p.price) <= Number(filters.maxPrice));

    return list;
  }, [products, search, filters, lowStockOnly]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filteredProducts.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  }

  async function handleDelete(id: string) {
    try {
      await API.delete(`/${id}`);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      pushToast("Product deleted");
    } catch (err: any) {
      pushToast(err?.response?.data?.message || "Delete failed", "err");
    }
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    try {
      await Promise.all(ids.map((id) => API.delete(`/${id}`)));
      setProducts((prev) => prev.filter((p) => !selectedIds.has(p.id)));
      setSelectedIds(new Set());
      pushToast(`Deleted ${ids.length} product(s)`);
    } catch {
      pushToast("Bulk delete failed", "err");
      fetchProducts();
    }
  }

  async function toggleStatus(product: Product) {
    const next = product.status === "active" ? "inactive" : "active";
    try {
      await API.patch(`/${product.id}/status`, { status: next });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, status: next } : p))
      );
      pushToast(`Product ${next === "active" ? "activated" : "deactivated"}`);
    } catch (err: any) {
      pushToast(err?.response?.data?.message || "Status update failed", "err");
    }
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const locations = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.location) set.add(p.location);
    });
    return Array.from(set).sort();
  }, [products]);

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">{sellerType === "individual" ? "My Listings" : "Products"}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {loading ? <span className="inline-flex items-center gap-1.5"><Spinner size="sm" /> Loading…</span> : `${filteredProducts.length} product${filteredProducts.length !== 1 ? "s" : ""}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search products..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-56 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </div>

          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition ${
              filtersOpen || activeFilterCount > 0
                ? "border-indigo-300 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <div className="flex rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <button
              onClick={() => setViewMode("table")}
              className={`rounded-l-xl px-3 py-1.5 text-sm ${
                viewMode === "table" ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "text-gray-500 dark:text-gray-400"
              }`}
            >
              Table
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`rounded-r-xl px-3 py-1.5 text-sm ${
                viewMode === "grid" ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "text-gray-500 dark:text-gray-400"
              }`}
            >
              Grid
            </button>
          </div>

          <button
            onClick={() => fetchProducts()}
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          >
            Refresh
          </button>

          <button
            onClick={() => navigate("/seller/add-product")}
            disabled={!sellerId}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Product
          </button>
        </div>
      </div>

      {/* Low stock view (opened from the dashboard's Restock alert) */}
      {lowStockOnly && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
          <span>
            <strong>Low stock:</strong> showing active listings on their last item. Click <strong>Edit</strong> to raise the stock.
          </span>
          <button
            type="button"
            onClick={() => navigate("/seller/products")}
            className="font-semibold underline-offset-2 hover:underline"
          >
            Show all products
          </button>
        </div>
      )}

      {/* Filters */}
      {filtersOpen && (
        <div className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Category</label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Status</label>
            <select
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="inactive">Inactive</option>
              <option value="pending">Pending</option>
              <option value="sold">Sold</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Location</label>
            <select
              value={filters.location}
              onChange={(e) => setFilters((f) => ({ ...f, location: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              {locations.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Type</label>
            <select
              value={filters.is_auction}
              onChange={(e) => setFilters((f) => ({ ...f, is_auction: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              <option value="false">Fixed Price</option>
              {BIDDING_ENABLED && <option value="true">Auction</option>}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Min Price</label>
            <input
              type="number"
              value={filters.minPrice}
              onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value }))}
              placeholder="0"
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={() =>
                setFilters({
                  category: "",
                  status: "",
                  location: "",
                  is_auction: "",
                  minPrice: "",
                  maxPrice: "",
                })
              }
              className="h-9 w-full rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
            >
              Clear All
            </button>
          </div>
        </div>
      )}

      {/* Bulk */}
      {selectedIds.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
            {selectedIds.size} selected
          </span>
          <button
            onClick={handleBulkDelete}
            className="rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
          >
            Delete Selected
          </button>
          <button onClick={() => setSelectedIds(new Set())} className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
            Clear
          </button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <LoadingState variant="table" rows={6} label="Loading your products…" />
      )}

      {/* Table */}
      {!loading && viewMode === "table" && (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-900/50">
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={filteredProducts.length > 0 && selectedIds.size === filteredProducts.length}
                    onChange={toggleSelectAll}
                    className="h-3.5 w-3.5 rounded border-gray-300 dark:border-gray-600 text-indigo-600 dark:text-indigo-400"
                  />
                </th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Product</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Category</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Price</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Location</th>
                {sellerType === "business" && (
                  <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Stock</th>
                )}
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Views</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Status</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Created</th>
                <th className="px-4 py-3 font-semibold text-gray-600 dark:text-gray-300">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={sellerType === "business" ? 10 : 9} className="px-4 py-12 text-center text-gray-400 dark:text-gray-500">
                    No products found. Click “Add Product” to create one.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => (
                  <tr
                    key={product.id}
                    className="border-b border-gray-50 transition hover:bg-gray-50/50 dark:border-gray-700/50 dark:hover:bg-gray-700/20"
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(product.id)}
                        onChange={() => toggleSelect(product.id)}
                        className="h-3.5 w-3.5 rounded border-gray-300 dark:border-gray-600 text-indigo-600 dark:text-indigo-400"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={product.images?.[0] || "https://via.placeholder.com/80?text=No+Image"}
                          alt={product.title}
                          className="h-10 w-10 rounded-lg object-cover bg-gray-100 dark:bg-gray-800"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gray-900 dark:text-white max-w-[200px]">
                            {product.title}
                          </p>
                          <p className="text-xs text-gray-400 dark:text-gray-500">
                            {displayCondition(product.condition)}
                            {product.is_auction ? " · Auction" : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{product.category}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {formatCurrency(Number(product.price))}
                      </p>
                      {product.old_price && Number(product.old_price) > Number(product.price) && (
                        <p className="text-xs text-gray-400 dark:text-gray-500 line-through">
                          {formatCurrency(Number(product.old_price))}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{product.location || "—"}</td>
                    {sellerType === "business" && (
                      <td className="px-4 py-3">
                        <StockLabel product={product} />
                      </td>
                    )}
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{product.views || 0}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          STATUS_STYLES[product.status] || STATUS_STYLES.draft
                        }`}
                      >
                        {product.status}
                      </span>
                      {product.status === "rejected" && product.rejection_reason && (
                        <p className="mt-1 max-w-[220px] text-xs text-rose-600 dark:text-rose-400" title={product.rejection_reason}>
                          Reason: {product.rejection_reason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">{formatDate(product.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setModalProduct(product)}
                          title="Edit"
                          className="rounded-lg p-1.5 text-gray-400 dark:text-gray-500 hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-700"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => toggleStatus(product)}
                          disabled={!['active', 'inactive'].includes(product.status)}
                          title={['active', 'inactive'].includes(product.status)
                            ? product.status === "active" ? "Deactivate" : "Activate"
                            : "Pending admin approval"}
                          className="rounded-lg p-1.5 text-gray-400 dark:text-gray-500 hover:bg-gray-100 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-700"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(product.id)}
                          title="Delete"
                          className="rounded-lg p-1.5 text-gray-400 dark:text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Grid */}
      {!loading && viewMode === "grid" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((product) => (
            <div
              key={product.id}
              className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-gray-700 dark:bg-gray-800"
            >
              <div className="relative mb-3">
                <img
                  src={product.images?.[0] || "https://via.placeholder.com/300?text=No+Image"}
                  alt={product.title}
                  className="h-40 w-full rounded-xl object-cover bg-gray-100 dark:bg-gray-800"
                />
                <span
                  className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                    STATUS_STYLES[product.status] || STATUS_STYLES.draft
                  }`}
                  title={product.status === "rejected" && product.rejection_reason ? `Reason: ${product.rejection_reason}` : undefined}
                >
                  {product.status}
                </span>
                {product.is_auction && (
                  <span className="absolute right-2 top-2 rounded-full bg-purple-50 dark:bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-700 dark:text-purple-300">
                    Auction
                  </span>
                )}
              </div>
              <h3 className="mb-1 truncate font-semibold text-gray-900 dark:text-white">
                {product.title}
              </h3>
              <p className="mb-2 truncate text-xs text-gray-400 dark:text-gray-500">
                {product.category} · {product.location || "—"}
              </p>
              {/* price on one line (old price beside it), then views + stock, so every card has the same height */}
              <div className="mb-1 flex items-baseline gap-2">
                <p className="font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(Number(product.price))}</p>
                {product.old_price && Number(product.old_price) > Number(product.price) && (
                  <p className="text-xs text-gray-400 dark:text-gray-500 line-through">
                    {formatCurrency(Number(product.old_price))}
                  </p>
                )}
              </div>
              <div className="mb-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-gray-500 dark:text-gray-400">{product.views || 0} views</span>
                {sellerType === "business" && <StockLabel product={product} />}
              </div>
              <div className="mt-auto flex gap-1">
                <button
                  onClick={() => setModalProduct(product)}
                  className="flex-1 rounded-lg border border-gray-200 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
                >
                  Edit
                </button>
                <button
                  onClick={() => setConfirmDeleteId(product.id)}
                  className="rounded-lg border border-red-200 px-2 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 dark:border-red-500/30"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalProduct && sellerId && (
        <ProductModal
          product={modalProduct === "new" ? null : modalProduct}
          sellerId={sellerId}
          sellerType={sellerType}
          onClose={closeProductModal}
          onSaved={() => {
            pushToast(modalProduct === "new" ? "Product created" : "Product updated");
            fetchProducts();
          }}
        />
      )}

      {/* Delete confirm */}
      {confirmDeleteId && (
        <ModalShell
          onClose={() => setConfirmDeleteId(null)}
          ariaLabelledBy="delete-product-title"
          contentClassName="max-w-sm"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-900">
            <h3 id="delete-product-title" className="mb-2 text-lg font-bold text-gray-900 dark:text-white">Delete Product?</h3>
            <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">This cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:text-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(confirmDeleteId)}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}
