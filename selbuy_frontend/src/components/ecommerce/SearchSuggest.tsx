import { useEffect, useMemo, useRef, useState } from "react";
import { appNavigate } from "../../lib/navigation";
import { Clock, LayoutGrid, Search, X } from "lucide-react";
import { API_BASE } from "../../lib/api";
import { trackRecommendationSignal } from "../../lib/recommendationSignals";

type SuggestProduct = { id: string; title: string; category?: string; price?: number; image?: string | null; is_auction?: boolean };
type CategoryNode = { name: string; subs: string[] };

type Item =
  | { kind: "search"; text: string; didYouMean?: boolean }
  | { kind: "recent"; text: string }
  | { kind: "category"; main: string; sub?: string; label: string }
  | { kind: "product"; product: SuggestProduct };

const RECENT_KEY = "selbuy_recent_searches";

function readRecent(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value.filter((v) => typeof v === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(text: string) {
  const term = text.trim();
  if (!term) return;
  try {
    const next = [term, ...readRecent().filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

/** Bold the part of `text` that matches what the user typed. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <strong style={{ color: "var(--accent)" }}>{text.slice(i, i + q.length)}</strong>
      {text.slice(i + q.length)}
    </>
  );
}

export default function SearchSuggest({
  value,
  onChange,
  onSubmit,
  onPickCategory,
  categoryTree = [],
  placeholder = "Search products, brands, categories...",
  panelStyle,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
  onPickCategory?: (main: string, sub?: string) => void;
  categoryTree?: CategoryNode[];
  placeholder?: string;
  /** adjust dropdown placement, e.g. { left: -40, right: -46 } to span the whole search pill */
  panelStyle?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [products, setProducts] = useState<SuggestProduct[]>([]);
  // spelling correction from the server, e.g. "samsng" -> "samsung"
  const [corrected, setCorrected] = useState("");
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => readRecent());
  const inputRef = useRef<HTMLInputElement>(null);
  const term = value.trim();

  // Debounced server suggestions
  useEffect(() => {
    if (term.length < 1) {
      setProducts([]);
      setCorrected("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/products/suggest?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        const json = await res.json();
        if (json?.success) {
          setProducts(Array.isArray(json.products) ? json.products : []);
          setCorrected(typeof json.corrected === "string" ? json.corrected : "");
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setProducts([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [term]);

  // Category matches come from the local category tree (instant, no request)
  const categoryItems = useMemo<Item[]>(() => {
    if (term.length < 2) return [];
    const q = term.toLowerCase();
    const out: Item[] = [];
    for (const node of categoryTree) {
      if (node.name.toLowerCase().includes(q)) out.push({ kind: "category", main: node.name, label: node.name });
      for (const sub of node.subs || []) {
        if (sub !== node.name && sub.toLowerCase().includes(q)) {
          out.push({ kind: "category", main: node.name, sub, label: `${sub} in ${node.name}` });
        }
      }
    }
    return out.slice(0, 3);
  }, [term, categoryTree]);

  const items = useMemo<Item[]>(() => {
    if (!term) return recent.map((text) => ({ kind: "recent", text }));
    const recentMatches: Item[] = recent
      .filter((t) => t.toLowerCase().startsWith(term.toLowerCase()) && t.toLowerCase() !== term.toLowerCase())
      .slice(0, 2)
      .map((text) => ({ kind: "recent", text }));
    return [
      ...(corrected && corrected.toLowerCase() !== term.toLowerCase()
        ? [{ kind: "search" as const, text: corrected, didYouMean: true }]
        : []),
      { kind: "search", text: term },
      ...recentMatches,
      ...categoryItems,
      ...products.map((product) => ({ kind: "product" as const, product })),
    ];
  }, [term, recent, categoryItems, products, corrected]);

  useEffect(() => setActive(-1), [term]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const submit = (text: string) => {
    const t = text.trim();
    onChange(t);
    if (t) {
      saveRecentSearch(t);
      setRecent(readRecent());
    }
    onSubmit(t);
    close();
    inputRef.current?.blur();
  };

  const pick = (item: Item) => {
    if (item.kind === "search" || item.kind === "recent") return submit(item.text);
    if (item.kind === "category") {
      onChange("");
      onPickCategory?.(item.main, item.sub);
      close();
      return;
    }
    saveRecentSearch(term);
    void trackRecommendationSignal("click", item.product.id);
    appNavigate(`/product/${item.product.id}`);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (items.length ? (i + 1) % items.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (items.length ? (i <= 0 ? items.length - 1 : i - 1) : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && active >= 0 && items[active]) pick(items[active]);
      else submit(value);
    } else if (e.key === "Escape") {
      close();
    }
  };

  const clearRecent = () => {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      /* ignore */
    }
    setRecent([]);
  };

  const showPanel = open && (items.length > 0 || (term && loading));

  const rowStyle = (index: number): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "9px 14px",
    border: "none",
    background: index === active ? "var(--tint)" : "transparent",
    color: "var(--text)",
    fontSize: 14,
    textAlign: "left",
    cursor: "pointer",
  });

  return (
    <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(close, 150)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={Boolean(showPanel)}
        aria-autocomplete="list"
        aria-controls="search-suggestions"
        autoComplete="off"
        style={{ width: "100%", paddingRight: value ? 28 : undefined }}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--dim)", cursor: "pointer", display: "flex" }}
        >
          <X size={16} />
        </button>
      )}

      {showPanel && (
        <div
          id="search-suggestions"
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          style={{
            position: "absolute",
            top: "calc(100% + 14px)",
            left: -34,
            right: -120,
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 14,
            boxShadow: "0 18px 40px rgba(0,0,0,.18)",
            padding: "6px 0",
            zIndex: 70,
            maxHeight: 440,
            overflowY: "auto",
            ...panelStyle,
          }}
        >
          {!term && recent.length > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 14px", fontSize: 12, color: "var(--muted)" }}>
              <span>Recent searches</span>
              <button type="button" onClick={clearRecent} style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 12 }}>
                Clear
              </button>
            </div>
          )}

          {items.map((item, index) => {
            const common = {
              key: `${item.kind}-${index}`,
              role: "option" as const,
              "aria-selected": index === active,
              onMouseEnter: () => setActive(index),
              onClick: () => pick(item),
              style: rowStyle(index),
            };
            if (item.kind === "search") {
              return (
                <button type="button" {...common}>
                  <Search size={15} style={{ color: "var(--dim)" }} />
                  <span>
                    {item.didYouMean ? "Did you mean" : "Search for"} “<strong>{item.text}</strong>”{item.didYouMean ? "?" : ""}
                  </span>
                </button>
              );
            }
            if (item.kind === "recent") {
              return (
                <button type="button" {...common}>
                  <Clock size={15} style={{ color: "var(--dim)" }} />
                  <span><Highlight text={item.text} query={term} /></span>
                </button>
              );
            }
            if (item.kind === "category") {
              return (
                <button type="button" {...common}>
                  <LayoutGrid size={15} style={{ color: "var(--accent)" }} />
                  <span>
                    <Highlight text={item.label} query={term} />
                    <span style={{ color: "var(--muted)", fontSize: 12 }}> · category</span>
                  </span>
                </button>
              );
            }
            const p = item.product;
            return (
              <button type="button" {...common}>
                <span style={{ width: 38, height: 38, borderRadius: 8, overflow: "hidden", background: "var(--bg2)", flexShrink: 0 }}>
                  {p.image && <img src={p.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <Highlight text={p.title} query={term} />
                  </span>
                  <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
                    {p.category || "Product"}
                    {p.is_auction ? " · Auction" : ""}
                  </span>
                </span>
                {typeof p.price === "number" && (
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--price)", whiteSpace: "nowrap" }}>
                    Rs. {Number(p.price).toLocaleString("en-PK")}
                  </span>
                )}
              </button>
            );
          })}

          {term && loading && products.length === 0 && (
            <div style={{ padding: "8px 14px", fontSize: 13, color: "var(--muted)" }}>Searching…</div>
          )}
          {term.length >= 2 && !loading && products.length === 0 && categoryItems.length === 0 && (
            <div style={{ padding: "8px 14px", fontSize: 13, color: "var(--muted)" }}>No matching products — press Enter to search anyway</div>
          )}
        </div>
      )}
    </div>
  );
}
