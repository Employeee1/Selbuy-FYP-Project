"use client";

import type React from "react";
import { createContext, useState, useContext, useEffect, useCallback } from "react";
import { API_BASE } from "../lib/api";

export type Theme = "light" | "dark";
export type SiteSettings = {
  systemName: string;
  theme: Theme;
  logoUrl: string;
  faviconUrl: string;
  heroImageUrl: string;
  primaryColor: string;
  secondaryColor: string;
  navbar: Record<string, boolean>;
  footer: { enabled?: boolean; description?: string; email?: string; phone?: string; address?: string };
  company: { name?: string; email?: string; phone?: string; address?: string; description?: string };
  general: { allowBuyerRegistration?: boolean; allowSellerRegistration?: boolean; supportEmail?: string };
};
type ThemeContextType = { theme: Theme; settings: SiteSettings; toggleTheme: () => void };

/**
 * Theme rules:
 *  - The admin's site theme (Site Settings) is only the DEFAULT.
 *  - When a visitor presses the toggle, their choice is saved in this browser and always wins:
 *    it survives page refreshes and is not overwritten by the 30-second settings refresh.
 *  - index.html applies the saved choice before React loads, so there is no white flash.
 */
const THEME_STORAGE_KEY = "selbuy-theme";

function readSavedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage unavailable (private mode): the choice lasts for this visit only */
  }
}

function applyThemeClass(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}
const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const DEFAULT_SETTINGS: SiteSettings = {
  systemName: "Selbuy",
  theme: "light",
  logoUrl: "",
  faviconUrl: "",
  heroImageUrl: "",
  primaryColor: "#2F54F5",
  secondaryColor: "#8B3FEF",
  navbar: {},
  footer: {},
  company: {},
  general: {},
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>(() => readSavedTheme() || "light");
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    let active = true;
    const loadSiteSettings = async () => {
      try {
        const response = await fetch(`${API_BASE}/site-settings`, { credentials: "include" });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Site settings request failed");
        if (!active) return;
        const nextSettings = { ...DEFAULT_SETTINGS, ...result.settings } as SiteSettings;
        setSettings(nextSettings);
        if (!readSavedTheme()) setTheme(nextSettings.theme === "dark" ? "dark" : "light");
        setIsInitialized(true);
      } catch (error) {
        console.warn("Using default appearance because site settings could not be loaded:", error);
        if (active) {
          setSettings(DEFAULT_SETTINGS);
          if (!readSavedTheme()) setTheme("light");
          setIsInitialized(true);
        }
      }
    };
    const onSiteSettingsChanged = (event: Event) => {
      const next = (event as CustomEvent<SiteSettings>).detail;
      if (!next || typeof next !== "object") return;
      const merged = { ...DEFAULT_SETTINGS, ...next };
      setSettings(merged);
      if (!readSavedTheme()) setTheme(merged.theme === "dark" ? "dark" : "light");
    };
    const onSiteThemeChanged = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail;
      if (next !== "light" && next !== "dark") return;
      // A new site default only affects visitors who haven't picked a theme themselves.
      if (!readSavedTheme()) setTheme(next);
    };
    void loadSiteSettings();
    const interval = window.setInterval(() => void loadSiteSettings(), 30000);
    window.addEventListener("selbuy:site-settings-change", onSiteSettingsChanged);
    window.addEventListener("selbuy:site-theme-change", onSiteThemeChanged);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("selbuy:site-settings-change", onSiteSettingsChanged);
      window.removeEventListener("selbuy:site-theme-change", onSiteThemeChanged);
    };
  }, []);

  // Applied immediately (not only after settings load) so the page never flips back and forth.
  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  // Keep tabs in sync: toggling in one tab updates the others.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      if (event.newValue === "dark" || event.newValue === "light") setTheme(event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!isInitialized) return;
    document.documentElement.style.setProperty("--brand-primary", settings.primaryColor);
    document.documentElement.style.setProperty("--brand-secondary", settings.secondaryColor);
    document.documentElement.style.setProperty("--accent", settings.primaryColor);
    document.documentElement.style.setProperty("--accent-grad", `linear-gradient(135deg, ${settings.primaryColor} 0%, ${settings.secondaryColor} 100%)`);
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]') || document.createElement("link");
    favicon.rel = "icon";
    favicon.href = settings.faviconUrl || "/favicon.ico";
    if (!favicon.parentElement) document.head.appendChild(favicon);
    if (settings.systemName) document.documentElement.dataset.systemName = settings.systemName;
    if (settings.heroImageUrl) document.documentElement.style.setProperty("--site-hero-image", `url("${settings.heroImageUrl.replace(/["\\\\]/g, "")}")`);
  }, [isInitialized, settings]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === "light" ? "dark" : "light";
      saveTheme(next);
      return next;
    });
  }, []);

  return <ThemeContext.Provider value={{ theme, settings, toggleTheme }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
