"""
Selbuy AI Recommendation Service - test cases (FastAPI /recommend/live)

Run (from selbuy_ml/service):
    pip install pytest httpx
    python -m pytest tests -v
"""
import importlib
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SERVICE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SERVICE_DIR))
import app as service  # noqa: E402

client = TestClient(service.app)


def product(pid, title, category, price, views=0, condition="New", description=""):
    return {
        "product_id": pid, "title": title, "category": category, "price": price, "views": views,
        "condition": condition, "description": description,
    }


CATALOGUE = [
    product("p-iphone", "Apple iPhone 13 128GB", "Mobile Phones", 180000, views=40, condition="Used"),
    product("p-samsung", "Samsung Galaxy S22 smartphone", "Mobile Phones", 150000, views=35),
    product("p-redmi", "Xiaomi Redmi Note 12 phone", "Mobile Phones", 55000, views=20),
    product("p-hp", "HP EliteBook 840 laptop core i7", "Laptops", 120000, views=60),
    product("p-dell", "Dell Latitude 7490 laptop", "Laptops", 95000, views=30, condition="Used"),
    product("p-sofa", "Wooden 5 seater sofa set", "Furniture", 70000, views=200),
    product("p-table", "Dining table with 6 chairs", "Furniture", 45000, views=150),
    product("p-book", "Clean Code by Robert Martin book", "Books", 2500, views=10, condition="Used"),
    product("p-ps5", "Sony PlayStation 5 console", "Consoles", 160000, views=80, condition="Used"),
]
CATEGORY_OF = {p["product_id"]: p["category"] for p in CATALOGUE}


def recommend(**body):
    body.setdefault("products", CATALOGUE)
    response = client.post("/recommend/live", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def ids(result):
    return [r["product_id"] for r in result["recommendations"]]


# --------------------------------------------------------------------------- #
# TC-01 .. TC-03 : service endpoints                                          #
# --------------------------------------------------------------------------- #
def test_tc01_health_reports_model_loaded():
    data = client.get("/health").json()
    assert data["status"] == "ok"
    assert data["models_loaded"] is True, "artifacts/selbuy_model.json was not found"


def test_tc02_model_info_returns_trained_hybrid_weights():
    w = client.get("/model/info").json()["hybrid_weights"]
    assert set(w) == {"content", "collaborative", "popularity"}
    assert abs(sum(w.values()) - 1.0) < 1e-6
    assert w["collaborative"] > 0 and w["content"] > 0


def test_tc03_metrics_contain_precision_recall_map_hit():
    metrics = client.get("/metrics").json()["test_metrics"]
    text = str(metrics)
    for name in ("P@10", "R@10", "MAP@10", "Hit@10"):
        assert name in text, f"{name} missing from offline metrics"


# --------------------------------------------------------------------------- #
# TC-04 .. TC-06 : input handling                                             #
# --------------------------------------------------------------------------- #
def test_tc04_empty_catalogue_returns_empty_list():
    assert recommend(products=[])["recommendations"] == []


def test_tc05_top_n_is_respected():
    assert len(recommend(top_n=3)["recommendations"]) == 3


@pytest.mark.parametrize("bad_top_n", [0, 501])
def test_tc06_invalid_top_n_rejected(bad_top_n):
    r = client.post("/recommend/live", json={"top_n": bad_top_n, "products": CATALOGUE})
    assert r.status_code == 422


# --------------------------------------------------------------------------- #
# TC-07 : cold start (new user) -> popularity                                 #
# --------------------------------------------------------------------------- #
def test_tc07_cold_start_user_gets_most_viewed_products():
    result = recommend(top_n=3)
    assert result["source"] == "popular"
    assert ids(result) == ["p-sofa", "p-table", "p-ps5"]


# --------------------------------------------------------------------------- #
# TC-08 .. TC-12 : personalisation                                            #
# --------------------------------------------------------------------------- #
def test_tc08_viewing_a_phone_recommends_other_phones_first():
    result = recommend(top_n=3, interactions=[{"product_id": "p-iphone", "event_type": "view"}])
    assert result["source"] == "selbuy_live_content"
    top = ids(result)
    assert all(CATEGORY_OF[i] == "Mobile Phones" for i in top[:2]), top
    assert "p-sofa" not in top[:2]


def test_tc09_search_query_drives_recommendations():
    result = recommend(top_n=2, search_queries=["laptop"])
    assert set(ids(result)) == {"p-hp", "p-dell"}


def test_tc10_purchase_outweighs_a_single_view():
    result = recommend(top_n=1, interactions=[
        {"product_id": "p-sofa", "event_type": "view"},
        {"product_id": "p-hp", "event_type": "purchase"},
    ])
    assert CATEGORY_OF[ids(result)[0]] == "Laptops"


def test_tc11_removal_events_carry_no_interest():
    assert service.event_weight("wishlist_remove") == 0
    assert service.event_weight("remove_from_cart") == 0
    result = recommend(top_n=3, interactions=[{"product_id": "p-book", "event_type": "wishlist_remove"}])
    assert result["source"] == "popular"


def test_tc12_recent_activity_beats_old_activity():
    result = recommend(top_n=1, interactions=[
        {"product_id": "p-sofa", "event_type": "view", "age_days": 120},
        {"product_id": "p-dell", "event_type": "view", "age_days": 0},
    ])
    assert CATEGORY_OF[ids(result)[0]] == "Laptops"


def test_tc13_out_of_stock_profile_product_still_personalises():
    # The phone the user bought is sold out (not in products) but still describes their taste.
    sold_out = product("p-old-phone", "Samsung Galaxy A52 phone", "Mobile Phones", 60000)
    result = recommend(
        top_n=2,
        profile_products=[sold_out],
        interactions=[{"product_id": "p-old-phone", "event_type": "purchase"}],
    )
    assert "p-old-phone" not in ids(result)
    assert all(CATEGORY_OF[i] == "Mobile Phones" for i in ids(result))


def test_tc14_precomputed_weight_from_backend_is_used():
    result = recommend(top_n=2, interactions=[{"product_id": "p-ps5", "event_type": "weighted", "weight": 4.0}])
    assert ids(result)[0] != "p-sofa"
    assert result["source"] == "selbuy_live_content"


# --------------------------------------------------------------------------- #
# TC-15 .. TC-17 : feature helpers                                            #
# --------------------------------------------------------------------------- #
@pytest.mark.parametrize("raw,expected", [
    ("Mobile Phones", "Mobiles & Tablets"),
    ("Laptops", "Laptops & Computers"),
    ("Electronics > Headphones & Headsets", "Electronics"),
    ("Consoles", "Gaming"),
    ("Furniture", "Home & Living"),
])
def test_tc15_category_normalisation(raw, expected):
    assert service.canonical_category(raw) == expected


def test_tc16_used_condition_detection():
    assert service.is_used("Used - like new")
    assert service.is_used("Pre-owned")
    assert not service.is_used("Brand New")


def test_tc17_every_score_is_positive_and_sorted():
    result = recommend(top_n=9, interactions=[{"product_id": "p-redmi", "event_type": "view"}])
    scores = [r["score"] for r in result["recommendations"]]
    assert all(s > 0 for s in scores)
    assert scores == sorted(scores, reverse=True)


# --------------------------------------------------------------------------- #
# TC-18 : internal key protection                                             #
# --------------------------------------------------------------------------- #
def test_tc18_internal_key_required_when_configured(monkeypatch):
    monkeypatch.setattr(service, "INTERNAL_KEY", "secret")
    assert client.post("/recommend/live", json={"products": CATALOGUE}).status_code == 401
    ok = client.post("/recommend/live", json={"products": CATALOGUE}, headers={"x-internal-key": "secret"})
    assert ok.status_code == 200
