"""
Selbuy Hybrid Recommender - Training & Evaluation
=================================================

Proposal Section 7.3 / 7.4:
  * Dataset   : Kaggle "eCommerce behavior data from multi category store" (REES46),
                Oct + Nov 2019. A 1-in-40 user sample is used (see prepare_sample.sh).
  * Cleaning  : duplicates, incomplete rows, invalid prices, inactive users/items removed.
  * Features  : user_id, product_id, category_code, brand, price, event_type, event_time.
  * Split     : chronological 70% train / 15% validation / 15% test.
  * Models    : Popularity, Content-Based, Item-Based Collaborative Filtering, Hybrid.
  * Metrics   : Precision@K, Recall@K, MAP@K, NDCG@K, Hit Rate@K (K = 5, 10, 20).
  * Scenarios : (a) standard - every product has history
                (b) cold-start - 30% of products are brand-new listings with no history,
                    like Selbuy's one-of-a-kind used items. Hybrid weights are tuned on the
                    average of both scenarios.

Run:
    python train_evaluate.py --data ../data/rees46_sample.csv.gz --out ../artifacts
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp

SEED = 42
EVENT_WEIGHTS = {"view": 1.0, "cart": 3.0, "purchase": 5.0}   # proposal: views, saves(cart), purchases
RELEVANT_EVENTS = ("cart", "purchase")                       # what counts as a "hit" in the test window
TRAIN_Q, VAL_Q = 0.70, 0.85
MIN_USER_ITEMS, MIN_ITEM_USERS = 3, 5
MAX_ITEMS = 25_000
KNN = 50
KS = (5, 10, 20)
N_VAL_USERS, N_TEST_USERS = 3_000, 6_000
HALF_LIFE_DAYS = 21.0
TIE_TOLERANCE = 0.01        # weight sets within 1% of the best are treated as equal
COLD_ITEM_FRACTION = 0.30   # simulate new listings with no history (Selbuy used items are one-of-a-kind)

# REES46 category_code -> Selbuy main category (frontend CATEGORY_TREE). Used to export
# category-to-category affinity priors that transfer to Selbuy's own catalog.
SELBUY_CATEGORY_MAP = [
    ("electronics.smartphone", "Mobiles & Tablets"),
    ("electronics.tablet", "Mobiles & Tablets"),
    ("electronics.telephone", "Mobiles & Tablets"),
    ("electronics.clocks", "Watches"),
    ("electronics.camera", "Cameras"),
    ("electronics.video.tv", "Electronics"),
    ("electronics.audio", "Electronics"),
    ("electronics", "Electronics"),
    ("computers", "Laptops & Computers"),
    ("apparel", "Fashion"),
    ("accessories", "Accessories"),
    ("auto", "Vehicles"),
    ("sport", "Sports & Outdoor"),
    ("furniture", "Home & Living"),
    ("appliances", "Home & Living"),
    ("construction", "Home & Living"),
    ("country_yard", "Home & Living"),
    ("kids", "Books & Others"),
    ("stationery", "Books & Others"),
]


def to_selbuy_category(code: str) -> str | None:
    if not isinstance(code, str):
        return None
    for prefix, target in SELBUY_CATEGORY_MAP:
        if code == prefix or code.startswith(prefix + "."):
            return target
    return None


# --------------------------------------------------------------------------- #
# 1. Load + preprocess                                                         #
# --------------------------------------------------------------------------- #
def load_and_clean(path: Path) -> tuple[pd.DataFrame, dict]:
    raw = pd.read_csv(
        path,
        dtype={"event_type": "category", "category_code": "string", "brand": "string",
               "product_id": "int64", "user_id": "int64", "price": "float32"},
    )
    stats = {"raw_rows": int(len(raw))}
    df = raw.dropna(subset=["event_time", "event_type", "product_id", "user_id", "price"])
    df = df[df["event_type"].isin(EVENT_WEIGHTS.keys())]
    df = df[df["price"] > 0]
    df = df.drop_duplicates(subset=["user_id", "product_id", "event_type", "event_time"])
    stats["after_cleaning"] = int(len(df))

    df["ts"] = pd.to_datetime(df["event_time"], utc=True, errors="coerce")
    df = df.dropna(subset=["ts"]).drop(columns=["event_time"])
    df["category_code"] = df["category_code"].fillna("unknown")
    df["brand"] = df["brand"].fillna("unknown")
    df["weight"] = df["event_type"].map(EVENT_WEIGHTS).astype("float32")

    # Keep the most-interacted items (memory) then iteratively drop cold users/items.
    item_users = df.groupby("product_id")["user_id"].nunique()
    keep_items = item_users[item_users >= MIN_ITEM_USERS].nlargest(MAX_ITEMS).index
    df = df[df["product_id"].isin(keep_items)]
    for _ in range(3):
        user_items = df.groupby("user_id")["product_id"].nunique()
        df = df[df["user_id"].isin(user_items[user_items >= MIN_USER_ITEMS].index)]
        item_users = df.groupby("product_id")["user_id"].nunique()
        df = df[df["product_id"].isin(item_users[item_users >= MIN_ITEM_USERS].index)]

    stats.update({
        "final_rows": int(len(df)),
        "users": int(df["user_id"].nunique()),
        "items": int(df["product_id"].nunique()),
        "categories": int(df["category_code"].nunique()),
        "brands": int(df["brand"].nunique()),
        "events": {k: int(v) for k, v in df["event_type"].value_counts().items()},
        "date_range": [str(df["ts"].min()), str(df["ts"].max())],
    })
    return df.sort_values("ts").reset_index(drop=True), stats


# --------------------------------------------------------------------------- #
# 2. Item catalogue + content features                                         #
# --------------------------------------------------------------------------- #
def build_item_table(df: pd.DataFrame):
    items = (
        df.groupby("product_id")
        .agg(category_code=("category_code", "last"), brand=("brand", "last"), price=("price", "median"))
        .reset_index()
    )
    items["idx"] = np.arange(len(items))
    return items


def price_band(price: np.ndarray) -> np.ndarray:
    return np.round(np.log2(np.asarray(price, dtype=float) + 1)).astype(int)


def build_content_matrix(items: pd.DataFrame) -> sp.csr_matrix:
    """Features from proposal 7.4: category (3 levels), brand (~product type), price range."""
    rows, cols, vals = [], [], []
    vocab: dict[str, int] = {}

    def add(i, key, w):
        j = vocab.setdefault(key, len(vocab))
        rows.append(i); cols.append(j); vals.append(w)

    bands = price_band(items["price"].values)
    for i, (code, brand, band) in enumerate(zip(items["category_code"], items["brand"], bands)):
        parts = code.split(".")
        for level in range(1, len(parts) + 1):
            add(i, "cat:" + ".".join(parts[:level]), 1.0 + 0.5 * level)
        if brand != "unknown":
            add(i, "brand:" + brand, 1.5)
        top = parts[0]
        add(i, f"price:{top}:{band}", 1.0)
        add(i, f"price:{top}:{band - 1}", 0.4)
        add(i, f"price:{top}:{band + 1}", 0.4)

    X = sp.csr_matrix((vals, (rows, cols)), shape=(len(items), len(vocab)), dtype=np.float32)
    # IDF weighting so very common features ("electronics") count less
    df_counts = np.asarray((X > 0).sum(axis=0)).ravel()
    idf = np.log((1 + X.shape[0]) / (1 + df_counts)) + 1.0
    X = X @ sp.diags(idf.astype(np.float32))
    norms = np.sqrt(np.asarray(X.multiply(X).sum(axis=1)).ravel()) + 1e-9
    return sp.diags(1.0 / norms) @ X


# --------------------------------------------------------------------------- #
# 3. Models                                                                    #
# --------------------------------------------------------------------------- #
def interaction_matrix(df, user_index, n_items, now, decay=True, strongest=True):
    u = df["user_id"].map(user_index).values
    i = df["idx"].values
    w = df["weight"].values.astype(np.float32)
    if decay:
        age = (now - df["ts"]).dt.total_seconds().values / 86400.0
        w = w * np.power(0.5, age / HALF_LIFE_DAYS).astype(np.float32)
    frame = pd.DataFrame({"u": u, "i": i, "w": w})
    agg = frame.groupby(["u", "i"])["w"].max() if strongest else frame.groupby(["u", "i"])["w"].sum()
    uu, ii = zip(*agg.index) if len(agg) else ([], [])
    return sp.csr_matrix((agg.values, (uu, ii)), shape=(len(user_index), n_items), dtype=np.float32)


def item_cf_similarity(R: sp.csr_matrix, k: int = KNN) -> sp.csr_matrix:
    """Item-item cosine similarity (Sarwar et al. 2001), top-k neighbours per item."""
    Rc = R.tocsc()
    norms = np.sqrt(np.asarray(Rc.multiply(Rc).sum(axis=0)).ravel()) + 1e-9
    Rn = Rc @ sp.diags(1.0 / norms)
    S = (Rn.T @ Rn).tocsr()
    S.setdiag(0)
    S.eliminate_zeros()
    rows, cols, vals = [], [], []
    for i in range(S.shape[0]):
        start, end = S.indptr[i], S.indptr[i + 1]
        if start == end:
            continue
        data, idx = S.data[start:end], S.indices[start:end]
        if len(data) > k:
            top = np.argpartition(-data, k)[:k]
            data, idx = data[top], idx[top]
        rows.extend([i] * len(idx)); cols.extend(idx); vals.extend(data)
    return sp.csr_matrix((vals, (rows, cols)), shape=S.shape, dtype=np.float32)


def popularity_scores(df, n_items, now, window_days=14):
    recent = df[df["ts"] >= now - pd.Timedelta(days=window_days)]
    pop = np.zeros(n_items, dtype=np.float32)
    np.add.at(pop, df["idx"].values, df["weight"].values * 0.3)
    np.add.at(pop, recent["idx"].values, recent["weight"].values)
    pop = np.log1p(pop)
    return pop / (pop.max() + 1e-9)


def row_max_normalize(M: np.ndarray) -> np.ndarray:
    mx = M.max(axis=1, keepdims=True)
    mx[mx <= 0] = 1.0
    return np.clip(M, 0, None) / mx


class Recommender:
    def __init__(self, history: pd.DataFrame, items: pd.DataFrame, X: sp.csr_matrix):
        self.now = history["ts"].max()
        self.users = {u: n for n, u in enumerate(history["user_id"].unique())}
        self.n_items = len(items)
        self.R = interaction_matrix(history, self.users, self.n_items, self.now)
        self.S = item_cf_similarity(interaction_matrix(history, self.users, self.n_items, self.now, decay=False))
        self.X = X
        self.pop = popularity_scores(history, self.n_items, self.now)

    def component_scores(self, user_ids):
        rows = [self.users[u] for u in user_ids]
        Ru = self.R[rows]
        profile = Ru @ self.X                                   # content profile
        content = (profile @ self.X.T).toarray()
        cf = (Ru @ self.S).toarray()                            # item-based CF
        pop = np.repeat(self.pop[None, :], len(rows), axis=0)
        seen = Ru.toarray() > 0
        f32 = lambda a: row_max_normalize(a).astype(np.float32)
        return f32(content), f32(cf), pop.astype(np.float32), seen

    @staticmethod
    def combine(content, cf, pop, seen, w):
        score = w[0] * content + w[1] * cf + w[2] * pop
        score[seen] = -np.inf                                   # recommend new items only
        return score


# --------------------------------------------------------------------------- #
# 4. Metrics                                                                   #
# --------------------------------------------------------------------------- #
def evaluate(scores: np.ndarray, truth: list[set], ks=KS) -> dict:
    """Vectorised Precision/Recall/MAP/NDCG/Hit @K."""
    kmax = max(ks)
    n_users, n_items = scores.shape
    top = np.argpartition(-scores, kmax, axis=1)[:, :kmax]
    order = np.take_along_axis(scores, top, axis=1).argsort(axis=1)[:, ::-1]
    top = np.take_along_axis(top, order, axis=1)
    rows = np.repeat(np.arange(n_users, dtype=np.int64), [len(t) for t in truth])
    cols = np.fromiter((i for t in truth for i in t), dtype=np.int64)
    truth_keys = np.sort(rows * n_items + cols)
    rec_keys = np.arange(n_users, dtype=np.int64)[:, None] * n_items + top
    hits_all = np.isin(rec_keys, truth_keys)                                  # n_users x kmax
    n_rel = np.array([len(t) for t in truth], dtype=float)
    out = {}
    for k in ks:
        hits = hits_all[:, :k].astype(float)
        n_hit = hits.sum(axis=1)
        prec_at = np.cumsum(hits, axis=1) / (np.arange(k) + 1)
        ap = (prec_at * hits).sum(axis=1) / np.minimum(n_rel, k)
        dcg = (hits / np.log2(np.arange(2, k + 2))).sum(axis=1)
        disc = np.cumsum(1 / np.log2(np.arange(2, k + 2)))
        idcg = disc[(np.minimum(n_rel, k) - 1).astype(int)]
        out.update({f"P@{k}": float((n_hit / k).mean()), f"R@{k}": float((n_hit / n_rel).mean()),
                    f"MAP@{k}": float(ap.mean()), f"NDCG@{k}": float((dcg / idcg).mean()),
                    f"Hit@{k}": float((n_hit > 0).mean())})
    return out


def build_eval_set(history, future, n_users, rng):
    known = set(history["user_id"].unique())
    rel = future[future["event_type"].isin(RELEVANT_EVENTS)]
    seen = history.groupby("user_id")["idx"].agg(set)
    truth = {}
    for user, group in rel.groupby("user_id"):
        if user not in known:
            continue
        targets = set(group["idx"]) - seen.get(user, set())
        if targets:
            truth[user] = targets
    users = list(truth)
    rng.shuffle(users)
    users = users[:n_users]
    return users, [truth[u] for u in users]


def score_in_batches(model, users, weights, batch=750):
    parts = []
    for start in range(0, len(users), batch):
        c, f, p, s = model.component_scores(users[start:start + batch])
        parts.append(Recommender.combine(c, f, p, s, weights))
    return np.vstack(parts)


# --------------------------------------------------------------------------- #
# 5. Selbuy transfer artefacts                                                 #
# --------------------------------------------------------------------------- #
def category_affinity(df: pd.DataFrame) -> dict:
    """Category-to-category affinity at Selbuy category level, as cosine similarity between
    the sets of shoppers who engage with each category: co(A,B) / sqrt(n(A) * n(B)).
    (Lift and NPMI were also tried: they over-reward tiny categories such as cameras.)
    Values are scaled so the strongest related category of each source gets 0.8."""
    tmp = df.assign(sc=df["category_code"].map(to_selbuy_category)).dropna(subset=["sc"])
    user_cats = tmp.groupby("user_id")["sc"].agg(lambda s: set(s))
    totals: dict[str, int] = {}
    co: dict[str, dict[str, int]] = {}
    for cats in user_cats:
        for a in cats:
            totals[a] = totals.get(a, 0) + 1
            for b in cats:
                if a != b:
                    co.setdefault(a, {})[b] = co.setdefault(a, {}).get(b, 0) + 1
    result = {}
    for a, row in co.items():
        cos = {b: c / math.sqrt(totals[a] * totals[b]) for b, c in row.items() if c >= 20}
        if not cos:
            continue
        top = max(cos.values())
        result[a] = {b: round(v / top * 0.8, 4) for b, v in sorted(cos.items(), key=lambda x: -x[1])}
    return result


def price_tolerance(df: pd.DataFrame) -> dict:
    """How far purchased prices drift from the user's median viewed price (log2 ratio)."""
    views = df[df["event_type"] == "view"].groupby("user_id")["price"].median()
    buys = df[df["event_type"] == "purchase"][["user_id", "price"]]
    buys = buys[buys["user_id"].isin(views.index)]
    ratio = np.log2(buys["price"].values / views.loc[buys["user_id"]].values)
    return {"median_log2_ratio": float(np.median(ratio)), "p90_abs_log2_ratio": float(np.quantile(np.abs(ratio), 0.9))}


# --------------------------------------------------------------------------- #
# 6. Charts                                                                    #
# --------------------------------------------------------------------------- #
def make_charts(df, results, results_cold, grid, out_dir: Path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    out_dir.mkdir(parents=True, exist_ok=True)
    fig, axes = plt.subplots(1, 3, figsize=(15, 4))
    df["event_type"].value_counts().plot.bar(ax=axes[0], color="#4f46e5", title="Events by type (log)", logy=True)
    df["category_code"].str.split(".").str[0].value_counts().head(10).plot.barh(ax=axes[1], color="#0891b2", title="Top categories")
    df.set_index("ts").resample("D")["user_id"].count().plot(ax=axes[2], color="#16a34a", title="Events per day")
    fig.tight_layout(); fig.savefig(out_dir / "eda.png", dpi=120); plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(14, 4.5))
    colors = ["#94a3b8", "#0891b2", "#f59e0b", "#4f46e5"]
    for ax, (title, table) in zip(axes, [("Standard catalogue", results), ("With 30% new listings (cold-start)", results_cold)]):
        x = np.arange(len(table))
        for j, metric in enumerate(["Hit@10", "NDCG@10", "R@10"]):
            bars = ax.bar(x + (j - 1) * 0.27, table[metric], width=0.27, label=metric, color=["#4f46e5", "#0891b2", "#f59e0b"][j])
            for b, v in zip(bars, table[metric]):
                ax.text(b.get_x() + b.get_width() / 2, v, f"{v:.3f}", ha="center", va="bottom", fontsize=7)
        ax.set_xticks(x, table.index, rotation=15)
        ax.set_title(title); ax.legend(fontsize=8)
    fig.suptitle("Test set comparison @10 (higher is better)")
    fig.tight_layout(); fig.savefig(out_dir / "test_benchmark.png", dpi=120); plt.close(fig)

    g = pd.DataFrame(grid)
    pivot = g.pivot_table(index="w_content", columns="w_cf", values="NDCG@10")
    fig, ax = plt.subplots(figsize=(6, 5))
    im = ax.imshow(pivot.values, origin="lower", cmap="viridis")
    ax.set_xticks(range(len(pivot.columns)), [f"{c:.1f}" for c in pivot.columns])
    ax.set_yticks(range(len(pivot.index)), [f"{c:.1f}" for c in pivot.index])
    ax.set_xlabel("collaborative weight"); ax.set_ylabel("content weight")
    ax.set_title("Validation NDCG@10, avg of both scenarios\n(popularity weight = 1 - others)")
    fig.colorbar(im); fig.tight_layout(); fig.savefig(out_dir / "weight_grid.png", dpi=120); plt.close(fig)


# --------------------------------------------------------------------------- #
# main                                                                         #
# --------------------------------------------------------------------------- #
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="../data/rees46_sample.csv.gz")
    ap.add_argument("--out", default="../artifacts")
    args = ap.parse_args()
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)
    t0 = time.time()

    df, stats = load_and_clean(Path(args.data))
    print("[data]", json.dumps(stats, indent=1))
    items = build_item_table(df)
    df = df.merge(items[["product_id", "idx"]], on="product_id")
    X = build_content_matrix(items)

    t_train, t_val = df["ts"].quantile(TRAIN_Q), df["ts"].quantile(VAL_Q)
    train, val, test = df[df.ts < t_train], df[(df.ts >= t_train) & (df.ts < t_val)], df[df.ts >= t_val]
    stats["split"] = {"train": len(train), "validation": len(val), "test": len(test),
                      "train_end": str(t_train), "validation_end": str(t_val)}
    print("[split]", stats["split"])

    all_idx = items["idx"].values
    cold_items = set(rng.choice(all_idx, size=int(len(all_idx) * COLD_ITEM_FRACTION), replace=False).tolist())

    def scenario_models(history_df):
        warm_model = Recommender(history_df, items, X)
        cold_model = Recommender(history_df[~history_df["idx"].isin(cold_items)], items, X)
        return {"standard": warm_model, "cold_start": cold_model}

    # ---- tune hybrid weights on validation (average of both scenarios) ----
    val_models = scenario_models(train)
    val_sets = {}
    for name, mdl in val_models.items():
        hist = train if name == "standard" else train[~train["idx"].isin(cold_items)]
        users, truth = build_eval_set(hist, val, N_VAL_USERS, rng)
        users = [u for u in users if u in mdl.users]
        truth_map = dict(zip(*build_eval_set(hist, val, 10**9, np.random.default_rng(0))))
        val_sets[name] = (users, [truth_map[u] for u in users],
                          [mdl.component_scores(users[i:i + 750]) for i in range(0, len(users), 750)])
    grid = []
    steps = np.round(np.arange(0, 1.01, 0.1), 2)
    for wc in steps:
        for wf in steps:
            wp = round(1 - wc - wf, 2)
            if wp < 0:
                continue
            row = {"w_content": float(wc), "w_cf": float(wf), "w_pop": float(wp)}
            for name, (users, truth, comps) in val_sets.items():
                scores = np.vstack([Recommender.combine(c, f, p, s_, (wc, wf, wp)) for c, f, p, s_ in comps])
                m = evaluate(scores, truth, ks=(10,))
                row[f"{name}_NDCG@10"], row[f"{name}_Hit@10"] = m["NDCG@10"], m["Hit@10"]
            row["NDCG@10"] = (row["standard_NDCG@10"] + row["cold_start_NDCG@10"]) / 2
            grid.append(row)
    # Tie-break: among weight sets within 1% of the best validation score, prefer the most
    # content weight. REES46 has no titles/descriptions, so content is under-measured here,
    # while Selbuy listings (unique used items, no history) depend on content the most.
    top_score = max(g["NDCG@10"] for g in grid)
    near_best = [g for g in grid if g["NDCG@10"] >= top_score * (1 - TIE_TOLERANCE)]
    best = max(near_best, key=lambda g: (g["w_content"], g["NDCG@10"]))
    print(f"[tune] top validation NDCG@10={top_score:.4f}; {len(near_best)} weight sets within {TIE_TOLERANCE:.0%}")
    weights = (float(best["w_content"]), float(best["w_cf"]), float(best["w_pop"]))
    print(f"[tune] best weights content/cf/pop = {weights}  "
          f"standard NDCG@10={best['standard_NDCG@10']:.4f} cold-start NDCG@10={best['cold_start_NDCG@10']:.4f}")

    # ---- final test: models rebuilt on train + validation ----
    history = pd.concat([train, val])
    test_models = scenario_models(history)
    configs = {
        "Popularity": (0.0, 0.0, 1.0),
        "Content-Based": (1.0, 0.0, 0.0),
        "Item-Based CF": (0.0, 1.0, 0.0),
        "Hybrid (tuned)": weights,
    }
    all_rows, test_counts = {}, {}
    for scen, mdl in test_models.items():
        hist = history if scen == "standard" else history[~history["idx"].isin(cold_items)]
        test_users, test_truth = build_eval_set(hist, test, N_TEST_USERS, rng)
        keep = [i for i, u in enumerate(test_users) if u in mdl.users]
        test_users = [test_users[i] for i in keep]; test_truth = [test_truth[i] for i in keep]
        test_counts[scen] = len(test_users)
        for name, w in configs.items():
            r = evaluate(score_in_batches(mdl, test_users, w), test_truth)
            all_rows[(scen, name)] = r
            print(f"[test:{scen}] {name:15s} Hit@10={r['Hit@10']:.4f} NDCG@10={r['NDCG@10']:.4f}")
    results_all = pd.DataFrame(all_rows).T.round(4)
    results_all.index.names = ["scenario", "model"]
    results_all.to_csv(out / "results_test.csv")
    rows = {f"{scen} | {name}": v for (scen, name), v in all_rows.items()}
    results = results_all.xs("standard")
    results_cold = results_all.xs("cold_start")
    pd.DataFrame(grid).round(4).to_csv(out / "weight_grid.csv", index=False)
    test_users = test_counts
    val_users = {k: len(v[0]) for k, v in val_sets.items()}

    # ---- artefacts used by the Selbuy service ----
    full_cf = item_cf_similarity(interaction_matrix(df, {u: n for n, u in enumerate(df.user_id.unique())}, len(items), df.ts.max(), decay=False))
    selbuy_model = {
        "model": "Selbuy Hybrid Recommender v2 (content-based + item-based CF + popularity)",
        "trained_on": "REES46 eCommerce behavior data, Kaggle (Oct-Nov 2019, 1/40 user sample)",
        "trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hybrid_weights": {"content": weights[0], "collaborative": weights[1], "popularity": weights[2]},
        "weight_selection": "validation NDCG@10 averaged over standard + cold-start scenarios; "
                            "ties within 1% broken towards higher content weight",
        "event_weights": {"view": 1.0, "click": 1.0, "wishlist": 3.0, "add_to_cart": 3.0, "bid": 3.0, "purchase": 5.0},
        "decay_half_life_days": HALF_LIFE_DAYS,
        "knn_neighbours": KNN,
        "category_affinity": category_affinity(df),
        "price_tolerance": price_tolerance(df),
        "test_metrics": rows,
        "validation_users": val_users,
        "test_users": test_users,
        "cold_item_fraction": COLD_ITEM_FRACTION,
        "dataset": stats,
        "item_cf_density": float(full_cf.nnz / (full_cf.shape[0] ** 2)),
    }
    (out / "selbuy_model.json").write_text(json.dumps(selbuy_model, indent=2, default=float))
    make_charts(df, results, results_cold, grid, out / "charts")
    print(results_all.to_string())
    print(f"[done] {time.time() - t0:.0f}s -> {out}")


if __name__ == "__main__":
    main()
