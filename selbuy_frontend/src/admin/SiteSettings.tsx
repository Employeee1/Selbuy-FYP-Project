import { useEffect, useState } from "react";
import { Building2, ImagePlus, LoaderCircle, Palette, Save, Settings2, ShieldCheck, SunMoon, Upload } from "lucide-react";
import { API_BASE } from "../lib/api";

type SiteSettingsData = {
  systemName: string;
  theme: "light" | "dark";
  logoUrl: string;
  faviconUrl: string;
  heroImageUrl: string;
  primaryColor: string;
  secondaryColor: string;
  navbar: {
    showSearch: boolean;
    showCategories: boolean;
    showLogin: boolean;
    showSignup: boolean;
    showSell: boolean;
  };
  footer: {
    enabled: boolean;
    description: string;
    email: string;
    phone: string;
    address: string;
  };
  company: {
    name: string;
    email: string;
    phone: string;
    address: string;
    description: string;
  };
  general: {
    allowBuyerRegistration: boolean;
    allowSellerRegistration: boolean;
    supportEmail: string;
  };
};

const DEFAULTS: SiteSettingsData = {
  systemName: "Selbuy",
  theme: "light",
  logoUrl: "",
  faviconUrl: "",
  heroImageUrl: "",
  primaryColor: "#2F54F5",
  secondaryColor: "#8B3FEF",
  navbar: { showSearch: true, showCategories: true, showLogin: true, showSignup: true, showSell: true },
  footer: { enabled: true, description: "A trusted marketplace for everyday finds.", email: "", phone: "", address: "" },
  company: { name: "Selbuy", email: "", phone: "", address: "", description: "" },
  general: { allowBuyerRegistration: true, allowSellerRegistration: true, supportEmail: "" },
};

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900";
const input = "mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30 dark:border-gray-700 dark:bg-gray-800 dark:text-white";
const label = "block text-sm font-medium text-slate-700 dark:text-gray-300";

function tokenHeaders(json = false): HeadersInit {
  const token = localStorage.getItem("token") || "";
  return { ...(json ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${token}` };
}

export default function SiteSettings() {
  const [settings, setSettings] = useState<SiteSettingsData>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/site-settings`, { credentials: "include" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to load site settings");
        if (active) setSettings({ ...DEFAULTS, ...result.settings,
          navbar: { ...DEFAULTS.navbar, ...result.settings?.navbar },
          footer: { ...DEFAULTS.footer, ...result.settings?.footer },
          company: { ...DEFAULTS.company, ...result.settings?.company },
          general: { ...DEFAULTS.general, ...result.settings?.general },
        });
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load site settings");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const update = <K extends keyof SiteSettingsData>(key: K, value: SiteSettingsData[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const updateNested = (section: "navbar" | "footer" | "company" | "general", key: string, value: string | boolean) => {
    setSettings((current) => ({
      ...current,
      [section]: { ...current[section], [key]: value },
    }));
  };

  const upload = async (field: "logoUrl" | "faviconUrl" | "heroImageUrl", file?: File) => {
    if (!file) return;
    setUploading(field);
    setError("");
    setMessage("");
    try {
      const body = new FormData();
      body.append("asset", file);
      const response = await fetch(`${API_BASE}/admin/site-settings/assets`, {
        method: "POST",
        headers: tokenHeaders(),
        body,
      });
      const result = await response.json();
      if (!response.ok || !result.success || typeof result.url !== "string") {
        throw new Error(result.message || "Unable to upload image");
      }
      update(field, result.url);
      setMessage("Image uploaded. Save settings to publish it.");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Unable to upload image");
    } finally {
      setUploading("");
    }
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/site-settings`, {
        method: "PUT",
        headers: tokenHeaders(true),
        body: JSON.stringify({ settings }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save site settings");
      const saved = { ...DEFAULTS, ...result.settings };
      setSettings(saved);
      window.dispatchEvent(new CustomEvent("selbuy:site-settings-change", { detail: saved }));
      setMessage("Site settings saved and applied.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save site settings");
    } finally {
      setSaving(false);
    }
  };

  const uploadControl = (title: string, field: "logoUrl" | "faviconUrl" | "heroImageUrl", accept = "image/*") => (
    <div className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-gray-700">
      <div className="flex items-center gap-3">
        {settings[field] ? <img src={settings[field]} alt={title} className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-contain p-1 dark:border-gray-700" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:text-gray-500 dark:bg-gray-800"><ImagePlus size={20} /></span>}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800 dark:text-white">{title}</p>
          <p className="truncate text-xs text-slate-500 dark:text-gray-400">{settings[field] || "Choose an image to upload"}</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">
          {uploading === field ? <LoaderCircle className="animate-spin" size={14} /> : <Upload size={14} />}
          Upload
          <input className="sr-only" type="file" accept={accept} disabled={Boolean(uploading)} onChange={(event) => { void upload(field, event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
      <label className={label + " mt-3"}>Image URL<input className={input} type="url" value={settings[field]} onChange={(event) => update(field, event.target.value)} placeholder="https://..." /></label>
    </div>
  );

  if (loading) return <div className="flex min-h-80 items-center justify-center text-sm text-slate-500 dark:text-gray-400"><LoaderCircle className="mr-2 animate-spin" size={18} />Loading site settings…</div>;

  return (
    <form onSubmit={save} className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600 dark:text-indigo-400">Admin control center</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white md:text-3xl">Site Settings</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">Manage branding, appearance, navigation and company details across Selbuy.</p>
        </div>
        <button disabled={saving || Boolean(uploading)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:-translate-y-0.5 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
          {saving ? <LoaderCircle className="animate-spin" size={17} /> : <Save size={17} />}
          Save changes
        </button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">{message}</div>}

      <section className={card}>
        <div className="mb-4 flex items-center gap-2"><Palette className="text-indigo-600" size={19} /><h2 className="font-semibold text-slate-900 dark:text-white">Appearance & identity</h2></div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className={label}>System name<input required maxLength={80} className={input} value={settings.systemName} onChange={(event) => update("systemName", event.target.value)} /></label>
          <label className={label}>System theme<select className={input} value={settings.theme} onChange={(event) => update("theme", event.target.value as SiteSettingsData["theme"])}><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <label className={label}>Primary color<div className="mt-1 flex gap-2"><input aria-label="Primary color picker" type="color" className="h-11 w-14 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1" value={settings.primaryColor} onChange={(event) => update("primaryColor", event.target.value)} /><input className={input + " mt-0"} value={settings.primaryColor} onChange={(event) => update("primaryColor", event.target.value)} /></div></label>
          <label className={label}>Secondary color<div className="mt-1 flex gap-2"><input aria-label="Secondary color picker" type="color" className="h-11 w-14 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1" value={settings.secondaryColor} onChange={(event) => update("secondaryColor", event.target.value)} /><input className={input + " mt-0"} value={settings.secondaryColor} onChange={(event) => update("secondaryColor", event.target.value)} /></div></label>
        </div>
      </section>

      <section className={card}>
        <div className="mb-4 flex items-center gap-2"><ImagePlus className="text-indigo-600" size={19} /><h2 className="font-semibold text-slate-900 dark:text-white">Website branding</h2></div>
        <div className="grid gap-4 lg:grid-cols-3">
          {uploadControl("Website logo", "logoUrl")}
          {uploadControl("Favicon", "faviconUrl", "image/png,image/x-icon,image/vnd.microsoft.icon")}
          {uploadControl("Hero / campaign image", "heroImageUrl")}
        </div>
      </section>

      <section className={card}>
        <div className="mb-4 flex items-center gap-2"><Building2 className="text-indigo-600" size={19} /><h2 className="font-semibold text-slate-900 dark:text-white">Company information</h2></div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className={label}>Company name<input className={input} value={settings.company.name} onChange={(event) => updateNested("company", "name", event.target.value)} /></label>
          <label className={label}>Company email<input type="email" className={input} value={settings.company.email} onChange={(event) => updateNested("company", "email", event.target.value)} /></label>
          <label className={label}>Phone<input className={input} value={settings.company.phone} onChange={(event) => updateNested("company", "phone", event.target.value)} /></label>
          <label className={label}>Address<input className={input} value={settings.company.address} onChange={(event) => updateNested("company", "address", event.target.value)} /></label>
          <label className={label + " md:col-span-2"}>Company description<textarea rows={3} className={input} value={settings.company.description} onChange={(event) => updateNested("company", "description", event.target.value)} /></label>
        </div>
      </section>

      <section className={card}>
        <div className="mb-4 flex items-center gap-2"><Settings2 className="text-indigo-600" size={19} /><h2 className="font-semibold text-slate-900 dark:text-white">Navigation, footer & general configuration</h2></div>
        <div className="grid gap-5 lg:grid-cols-3">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-gray-200">Navbar</h3>
            {(["showSearch", "showCategories", "showLogin", "showSignup", "showSell"] as const).map((key) => <label key={key} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm text-slate-600 dark:border-gray-800 dark:text-gray-300"><span>{key.replace(/^show/, "Show ").replace(/([A-Z])/g, " $1")}</span><input type="checkbox" checked={settings.navbar[key]} onChange={(event) => updateNested("navbar", key, event.target.checked)} /></label>)}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-gray-200">Footer</h3>
            <label className="flex items-center justify-between border-b border-slate-100 py-2 text-sm text-slate-600 dark:border-gray-800 dark:text-gray-300"><span>Show footer</span><input type="checkbox" checked={settings.footer.enabled} onChange={(event) => updateNested("footer", "enabled", event.target.checked)} /></label>
            <label className={label + " mt-3"}>Footer description<textarea rows={3} className={input} value={settings.footer.description} onChange={(event) => updateNested("footer", "description", event.target.value)} /></label>
            <label className={label + " mt-3"}>Footer email<input type="email" className={input} value={settings.footer.email} onChange={(event) => updateNested("footer", "email", event.target.value)} /></label>
            <label className={label + " mt-3"}>Footer phone<input className={input} value={settings.footer.phone} onChange={(event) => updateNested("footer", "phone", event.target.value)} /></label>
            <label className={label + " mt-3"}>Footer address<input className={input} value={settings.footer.address} onChange={(event) => updateNested("footer", "address", event.target.value)} /></label>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-gray-200">System configuration</h3>
            {(["allowBuyerRegistration", "allowSellerRegistration"] as const).map((key) => <label key={key} className="flex items-center justify-between border-b border-slate-100 dark:border-gray-800 py-2 text-sm text-slate-600 dark:text-gray-300"><span>{key === "allowBuyerRegistration" ? "Allow buyer signups" : "Allow seller signups"}</span><input type="checkbox" checked={settings.general[key]} onChange={(event) => updateNested("general", key, event.target.checked)} /></label>)}
            <label className={label + " mt-3"}>Support email<input type="email" className={input} value={settings.general.supportEmail} onChange={(event) => updateNested("general", "supportEmail", event.target.value)} /></label>
          </div>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-gray-400"><SunMoon size={15} /> Theme, brand colors, system name and favicon apply after save and remain after refresh. <ShieldCheck size={15} /></p>
      </section>
    </form>
  );
}
