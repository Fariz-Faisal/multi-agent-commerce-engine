"""
Smart Recommendations (Module 5): workflow tests against the seeded database.
"""
import pytest

from app import db
from app.agents import recommendation
from app.orchestration.runner import run_task
from app.schemas import RecommendationInput


def recommend(**kwargs):
    return run_task("recommendations", RecommendationInput(**kwargs).model_dump(), task_id=1)


def product_id(name):
    return db.fetch_one("SELECT id FROM products WHERE name = %s", (name,))["id"]


def viewed(name, age_days=0.0, kind="view"):
    return {"product_id": product_id(name), "type": kind, "age_days": age_days}


def agents(result):
    return result["agents_involved"]


def slugs(result):
    return [p["category"]["slug"] for p in result["output"]["results"]]


# ---------------------------------------------------------------- similar / related
def test_similar_products_share_category_and_explain_why():
    base = product_id("Acer Nitro V 15")
    result = recommend(mode="similar", product_id=base, limit=5)
    out = result["output"]
    assert agents(result) == ["orchestrator", "recommendation", "result_aggregator"]  # no profile needed
    assert slugs(result) == ["laptops"] * 5
    assert base not in [p["id"] for p in out["results"]]
    assert all(p["relevance"]["matched"] for p in out["results"])
    scores = [p["relevance"]["score"] for p in out["results"]]
    assert scores == sorted(scores, reverse=True) and 0 <= scores[-1] <= scores[0] <= 100
    assert "gaming" in out["results"][0]["features"]  # a gaming laptop leads to gaming laptops


def test_related_products_are_useful_companions():
    laptop = recommend(mode="similar", product_id=product_id("Acer Nitro V 15"), limit=6)["output"]["related"]
    assert laptop and all(p["category"]["slug"] in {"headphones", "gaming", "tablets"} for p in laptop)
    assert all(p["specifications"]["platform"] == "pc" for p in laptop if p["category"]["slug"] == "gaming")
    phone = recommend(mode="similar", product_id=product_id("Apple iPhone 16"), limit=4)["output"]["related"]
    assert phone[0]["brand"] == "Apple"


def test_unavailable_products_are_never_recommended():
    for result in (recommend(mode="similar", product_id=product_id("Apple iPhone 16"), limit=24), recommend(limit=24)):
        assert all(p["isAvailable"] for p in result["output"]["results"] + result["output"]["related"])


def test_unknown_product_fails_clearly():
    result = recommend(mode="similar", product_id=999999)
    assert result["status"] == "FAILED"
    assert result["error"]["agent"] == "recommendation"


# ---------------------------------------------------------------- personal
def test_new_customers_get_a_varied_popular_list():
    result = recommend(limit=8)
    assert result["output"]["strategy"] == "popular"
    assert len(set(slugs(result))) == 8
    assert result["output"]["basedOn"] is None


def test_browsing_history_drives_recommendations():
    result = recommend(signals={"interactions": [viewed("Acer Nitro V 15"), viewed("Lenovo LOQ 15")]}, limit=6)
    out = result["output"]
    assert agents(result) == ["orchestrator", "preference_analysis", "recommendation", "result_aggregator"]
    assert out["strategy"] == "personal" and out["basedOn"]["categories"] == ["laptops"]
    assert slugs(result)[:3] == ["laptops"] * 3
    assert any("similar to" in reason for reason in out["results"][0]["relevance"]["matched"])
    assert not {"Acer Nitro V 15", "Lenovo LOQ 15"} & {p["name"] for p in out["results"]}  # already seen


def test_recommendations_follow_changed_interests():
    older = viewed("Acer Nitro V 15", age_days=40)
    newer = viewed("Sony WH-1000XM5", age_days=0)
    assert slugs(recommend(signals={"interactions": [older]}))[0] == "laptops"
    assert slugs(recommend(signals={"interactions": [newer, older]}))[0] == "headphones"


def test_searches_alone_are_enough():
    out = recommend(signals={"searches": ["samsung phone under 100k"]}, limit=4)["output"]
    assert out["basedOn"] == {"categories": ["smartphones"], "brands": ["samsung"], "maxPrice": None}
    assert (out["results"][0]["brand"], out["results"][0]["category"]["slug"]) == ("Samsung", "smartphones")


def test_saved_preferences_outweigh_a_click_and_the_budget_is_strict():
    out = recommend(
        signals={"interactions": [viewed("Acer Nitro V 15")],
                 "preferences": {"categories": ["tablets"], "brands": ["Apple"], "max_price": 150000}},
        limit=8,
    )["output"]
    assert out["basedOn"]["categories"][0] == "tablets"
    assert all(p["price"] <= 150000 for p in out["results"])
    top = out["results"][0]
    assert (top["brand"], top["category"]["slug"]) == ("Apple", "tablets")
    assert "matches your saved preferences" in top["relevance"]["matched"]


def test_purchases_count_more_than_views_and_are_not_suggested_again():
    out = recommend(signals={"interactions": [viewed("Canon EOS R50", kind="purchase"), viewed("Acer Nitro V 15")]}, limit=10)["output"]
    assert out["basedOn"]["categories"][0] == "cameras"
    assert "Canon EOS R50" not in [p["name"] for p in out["results"]]


def test_interactions_with_products_no_longer_sold_are_ignored():
    result = recommend(signals={"interactions": [{"product_id": 999999, "type": "view", "age_days": 1}]})
    assert result["status"] == "COMPLETED" and result["output"]["strategy"] == "popular"


def test_popularity_lifts_products(monkeypatch):
    popular = product_id("Razer DeathAdder Essential")
    monkeypatch.setattr(recommendation, "popularity", lambda: {popular: 1.0})
    top = recommend(limit=4)["output"]["results"][0]
    assert top["id"] == popular and top["relevance"]["matched"] == ["popular right now"]


# ---------------------------------------------------------------- input validation
@pytest.mark.parametrize("task_input", [
    {"mode": "similar"},
    {"mode": "magic"},
    {"limit": 0},
    {"limit": 100},
    {"signals": {"interactions": [{"product_id": 1, "type": "stolen", "age_days": 1}]}},
    {"signals": {"preferences": {"max_price": -5}}},
])
def test_invalid_input(client, auth_headers, task_input):
    res = client.post("/workflows/run", json={"task_type": "recommendations", "input": task_input}, headers=auth_headers)
    assert res.status_code == 422
