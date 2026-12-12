"""
Selbuy Recommendation Service (FastAPI)
=======================================

Proposal 8.5: "Connects the AI recommendation model with the backend ... returns
recommended products in JSON format."

What this service does
----------------------
* Loads the trained model card  `artifacts/selbuy_model.json`, produced by
  `training/train_evaluate.py` on the REES46 Kaggle dataset. The card holds:
    - hybrid weights tuned on validation data (content / collaborative / popularity)
    - event weights (view, cart, purchase ...)
    - category-affinity priors learned from 70k+ shoppers, mapped to Selbuy categories
    - offline test metrics (Precision@K, Recall@K, MAP@K, NDCG@K, Hit@K)
* POST /recommend/live : content-based scoring of the *live Selbuy catalogue*
  (TF-IDF over title/description/category + category, condition, price range,
  listing type) plus the learned category-affinity prior and popularity.
  Product IDs are Selbuy UUIDs, so no ID mapping is needed.
* The Node backend adds item-based collaborative filtering from Selbuy's own
  interaction tables and blends everything with the trained hybrid weights
  (GET /model/info).

Run:
    pip install -r requirements.txt
    uvicorn app:app --host 127.0.0.1 --port 8000
"""
from __future__ import annotations

import json
import math
import os
import re
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer

ARTIFACT = Path(os.getenv("SELBUY_MODEL_PATH", Path(__file__).resolve().parent.parent / "artifacts" / "selbuy_model.json"))
INTERNAL_KEY = os.getenv("ML_INTERNAL_KEY", "")

DEFAULT_MODEL = {
    "model": "Selbuy Hybrid Recommender (defaults - model card not found)",
    "hybrid_weights": {"content": 0.2, "collaborative": 0.4, "popularity": 0.4},
    "event_weights": {"view": 1.0, "click": 1.0, "wishlist": 3.0, "add_to_cart": 3.0, "bid": 3.0, "purchase": 5.0},
    "decay_half_life_days": 21.0,
    "category_affinity": {},
    "test_metrics": {},
}

# Selbuy CATEGORY_TREE (frontend) -> keywords used to normalise free-text categories
SELBUY_CATEGORIES = {
    "Mobiles & Tablets": ["mobile", "phone", "smartphone", "tablet", "ipad", "iphone", "android"],
    "Laptops & Computers": ["laptop", "computer", "desktop", "monitor", "storage", "notebook", "pc", "macbook", "keyboard", "mouse"],
    "Electronics": ["electronic", "headphone", "headset", "speaker", "tv", "television", "audio", "wearable", "earbuds"],
    "Fashion": ["fashion", "shoe", "shoes", "sneaker", "clothing", "shirt", "dress", "men's", "women's", "apparel", "jewellery", "jewelry"],
    "Vehicles": ["vehicle", "car", "cars", "motorbike", "bike", "bicycle", "spare part", "auto"],
    "Home & Living": ["home", "living", "furniture", "kitchen", "decor", "appliance", "sofa", "table", "chair", "bed"],
    "Sports & Outdoor": ["sport", "fitness", "outdoor", "gym", "cricket", "football"],
    "Gaming": ["gaming", "game", "console", "playstation", "xbox", "nintendo"],
    "Cameras": ["camera", "dslr", "mirrorless", "lens", "lenses", "action camera"],
    "Watches": ["watch", "watches", "smartwatch", "smart watch"],
    "Accessories": ["accessories", "accessory", "bag", "wallet", "sunglasses", "belt"],
    "Books & Others": ["book", "books", "stationery", "collectible", "other", "kids", "toy"],
}


def load_model() -> dict:
    try:
        card = json.loads(ARTIFACT.read_text(encoding="utf-8"))
        return {**DEFAULT_MODEL, **card}
    except FileNotFoundError:
        return dict(DEFAULT_MODEL)


MODEL = load_model()
app = FastAPI(title="Selbuy Recommendation Service", version="2.0.0")


# --------------------------------------------------------------------------- #
# Schemas                                                                      #
# --------------------------------------------------------------------------- #
class Product(BaseModel):
    product_id: str
    title: str = ""
    description: str = ""
    category: str = ""
    price: Optional[float] = None
    condition: Optional[str] = None
    is_auction: Optional[bool] = None
    location: Optional[str] = None
    views: float = 0


class Interaction(BaseModel):
    product_id: Optional[str] = None
    event_type: str = "view"
    search_query: Optional[str] = None
    age_days: Optional[float] = None
    weight: Optional[float] = None   # pre-computed net interest (already decayed, removals cancelled)


class LiveRequest(BaseModel):
    top_n: int = Field(20, ge=1, le=500)
    products: list[Product]
    interactions: list[Interaction] = []
    search_queries: list[str] = []
    profile_products: list[Product] = []   # seed products the user interacted with (may be out of stock)


# --------------------------------------------------------------------------- #
# Feature helpers                                                              #
# --------------------------------------------------------------------------- #
# Exact names from the frontend CATEGORY_TREE (main categories and their subcategories)
SELBUY_SUBCATEGORIES = {
    "Mobiles & Tablets": ["Mobile Phones", "Tablets", "Mobile Accessories", "Smart Watches"],
    "Laptops & Computers": ["Laptops", "Desktops", "Computer Accessories", "Monitors", "Storage"],
    "Electronics": ["Headphones & Headsets", "Speakers", "Cameras", "TV & Home Appliances", "Wearables"],
    "Fashion": ["Men's Fashion", "Women's Fashion", "Shoes", "Bags", "Watches & Jewellery"],
    "Vehicles": ["Cars", "Motorbikes", "Spare Parts", "Bicycles"],
    "Home & Living": ["Furniture", "Kitchen", "Home Decor", "Appliances"],
    "Sports & Outdoor": ["Sports Equipment", "Fitness", "Outdoor Gear"],
    "Gaming": ["Consoles", "Games", "Gaming Accessories", "PC Gaming"],
    "Cameras": ["DSLR", "Mirrorless", "Lenses", "Action Cameras"],
    "Watches": ["Luxury Watches", "Casual Watches"],
    "Accessories": ["Wallets", "Sunglasses", "Belts"],
    "Books & Others": ["Books", "Stationery", "Collectibles", "Other"],
}
EXACT_CATEGORY = {name.lower(): name for name in SELBUY_CATEGORIES}
for _main, _subs in SELBUY_SUBCATEGORIES.items():
    for _sub in _subs:
        EXACT_CATEGORY.setdefault(_sub.lower(), _main)


def canonical_category(category: str, title: str = "") -> Optional[str]:
    raw = (category or "").strip().lower()
    for part in [raw] + [p.strip() for p in re.split(r"[>/|,]", raw) if p.strip()][::-1]:
        if part in EXACT_CATEGORY:
            return EXACT_CATEGORY[part]
    text = f" {raw} "
    best, best_hits = None, 0
    for name, words in SELBUY_CATEGORIES.items():
        hits = sum(1 for w in words if re.search(rf"\b{re.escape(w)}", text))
        if hits > best_hits:
            best, best_hits = name, hits
    if best is None and title:
        return canonical_category(title)
    return best


def is_used(condition: Optional[str]) -> bool:
    return bool(re.search(r"used|second|refurb|like-?\s?new|fair", condition or "", re.I))


def price_band(price: Optional[float]) -> Optional[int]:
    if price is None or not np.isfinite(price) or price <= 0:
        return None
    return int(round(math.log2(price + 1)))


def structured_tokens(p: Product) -> str:
    tokens = []
    canon = canonical_category(p.category, p.title)
    if canon:
        tokens.append("scat_" + re.sub(r"\W+", "_", canon.lower()))
    if p.category:
        tokens.append("cat_" + re.sub(r"\W+", "_", p.category.lower()))
    tokens.append("cond_used" if is_used(p.condition) else "cond_new")
    if p.is_auction is not None:
        tokens.append("type_auction" if p.is_auction else "type_fixed")
    band = price_band(p.price)
    if band is not None:
        # price range only means something inside a category (a phone and a sofa can cost the same)
        scope = re.sub(r"\W+", "_", (canon or p.category or "any").lower())
        tokens += [f"price_{scope}_{band}"] * 2 + [f"price_{scope}_{band - 1}", f"price_{scope}_{band + 1}"]
    return " ".join(tokens)


def document(p: Product) -> str:
    # title counted twice: it is the most informative field for marketplace listings
    return f"{p.title} {p.title} {p.category} {p.description[:500]} {structured_tokens(p)}"


def event_weight(event_type: str) -> float:
    aliases = {"wishlist_add": "wishlist", "cart": "add_to_cart", "transaction": "purchase"}
    key = aliases.get(event_type.lower(), event_type.lower())
    if key.endswith("_remove") or key == "remove_from_cart":
        return 0.0
    return float(MODEL["event_weights"].get(key, 1.0))


def normalise(v: np.ndarray) -> np.ndarray:
    m = float(v.max()) if v.size else 0.0
    return np.clip(v, 0, None) / m if m > 0 else np.zeros_like(v)


# --------------------------------------------------------------------------- #
# Endpoints                                                                    #
# --------------------------------------------------------------------------- #
def check_key(key: Optional[str]):
    if INTERNAL_KEY and key != INTERNAL_KEY:
        raise HTTPException(status_code=401, detail="invalid internal key")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "models_loaded": ARTIFACT.exists(),
        "live_catalog_model": True,
        "model": MODEL.get("model"),
        "trained_at": MODEL.get("trained_at"),
        "strategies": ["hybrid", "content", "collaborative", "popular"],
    }


@app.get("/model/info")
def model_info(x_internal_key: Optional[str] = Header(default=None)):
    check_key(x_internal_key)
    return {
        "model": MODEL.get("model"),
        "trained_on": MODEL.get("trained_on"),
        "trained_at": MODEL.get("trained_at"),
        "hybrid_weights": MODEL["hybrid_weights"],
        "event_weights": MODEL["event_weights"],
        "decay_half_life_days": MODEL.get("decay_half_life_days"),
    }


@app.get("/metrics")
def metrics():
    return {"test_metrics": MODEL.get("test_metrics", {}), "dataset": MODEL.get("dataset", {})}


@app.post("/recommend/live")
def recommend_live(req: LiveRequest, x_internal_key: Optional[str] = Header(default=None)):
    check_key(x_internal_key)
    if not req.products:
        return {"source": "selbuy_live_content", "recommendations": []}

    catalogue = {p.product_id: p for p in req.products}
    for p in req.profile_products:
        catalogue.setdefault(p.product_id, p)
    ids = list(catalogue)
    index = {pid: i for i, pid in enumerate(ids)}
    candidates = [index[p.product_id] for p in req.products]

    vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True, token_pattern=r"(?u)\b[\w']{2,}\b")
    X = vectorizer.fit_transform([document(catalogue[pid]) for pid in ids])

    # ---- user profile (content) ----
    half_life = float(MODEL.get("decay_half_life_days") or 21.0)
    weights = np.zeros(len(ids))
    for event in req.interactions:
        if event.product_id and event.product_id in index:
            if event.weight is not None:
                weights[index[event.product_id]] += max(0.0, float(event.weight))
                continue
            decay = 0.5 ** ((event.age_days or 0) / half_life)
            weights[index[event.product_id]] += event_weight(event.event_type) * decay
    profile = X.T @ weights if weights.any() else None

    queries = [q for q in (req.search_queries or []) if q and q.strip()]
    queries += [e.search_query for e in req.interactions if e.search_query]
    if queries:
        q_vec = vectorizer.transform([" ".join(dict.fromkeys(queries))]).toarray().ravel()
        boost = max(1.0, weights.sum() * 0.5)
        profile = q_vec * boost if profile is None else np.asarray(profile).ravel() + q_vec * boost

    Xc = X[candidates]
    content = normalise(np.asarray(Xc @ np.asarray(profile).ravel()).ravel()) if profile is not None else np.zeros(len(candidates))

    # ---- category-affinity prior learned from REES46 shoppers ----
    affinity = MODEL.get("category_affinity") or {}
    user_cats: dict[str, float] = {}
    for pid, w in zip(ids, weights):
        if w > 0:
            c = canonical_category(catalogue[pid].category, catalogue[pid].title)
            if c:
                user_cats[c] = user_cats.get(c, 0) + w
    for q in queries:
        c = canonical_category(q)
        if c:
            user_cats[c] = user_cats.get(c, 0) + 2.0
    total = sum(user_cats.values()) or 1.0
    prior = np.zeros(len(candidates))
    for j, i in enumerate(candidates):
        c = canonical_category(catalogue[ids[i]].category, catalogue[ids[i]].title)
        if not c:
            continue
        prior[j] = sum(w / total * (1.0 if c == uc else affinity.get(uc, {}).get(c, 0.0))
                       for uc, w in user_cats.items())

    # ---- popularity ----
    pop = normalise(np.log1p(np.array([max(0.0, catalogue[ids[i]].views) for i in candidates])))

    hw = MODEL["hybrid_weights"]
    has_personal = bool(user_cats) or profile is not None
    score = (0.8 * content + 0.2 * prior) if has_personal else pop
    # Small popularity tie-breaker so equal content scores favour proven listings
    score = score + 0.05 * pop

    top = np.argsort(-score)[: req.top_n]
    return {
        "source": "selbuy_live_content" if has_personal else "popular",
        "hybrid_weights": hw,
        "recommendations": [
            {
                "product_id": ids[candidates[j]],
                "score": round(float(score[j]), 5),
                "content": round(float(content[j]), 4),
                "category_prior": round(float(prior[j]), 4),
                "popularity": round(float(pop[j]), 4),
            }
            for j in top
            if score[j] > 0
        ],
    }
