"""
Recommendation Agent (Smart Recommendations).

Technique: content-based filtering. Products are compared through their
TF-IDF vectors (the same index the search uses) and the result is combined
with explainable rules. No trained model, and every suggestion carries the
reason it was chosen.

PERSONAL   score = 0.40 similarity to products the customer viewed or bought
                 + 0.25 category interest + 0.15 brand interest
                 + 0.10 popularity        + 0.10 usual price level
SIMILAR    score = 0.45 text similarity + 0.25 shared features
                 + 0.20 price closeness  + 0.10 same brand   (same category)
           (the first and last part shrink while there is little browsing to
           set against saved preferences)
RELATED    products of other categories that go well with it (rule table)
"""
from __future__ import annotations

import math

import numpy as np

from app import db
from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder
from app.search.ranker import product_dict, tfidf_index

# What customers usually need next to a product of this category.
COMPLEMENTS = {
    "smartphones": ["headphones", "smartwatches"],
    "laptops": ["headphones", "gaming", "tablets"],
    "headphones": ["smartphones", "smartwatches"],
    "smartwatches": ["smartphones", "headphones"],
    "tablets": ["headphones", "laptops"],
    "cameras": ["laptops", "tablets"],
    "televisions": ["gaming", "headphones"],
    "gaming": ["televisions", "headphones", "laptops"],
}
POPULARITY_DAYS = 30
# Of the gaming products, only PC accessories go with a laptop and only consoles with a TV.
GAMING_PLATFORMS = {"laptops": {"pc"}, "televisions": {"playstation", "xbox", "nintendo"}}


def popularity() -> dict[int, float]:
    """How many different customers viewed each product recently, scaled to 0-1.
    One person's clicks do not make a product popular, so two are required."""
    rows = db.fetch_all(
        "SELECT product_id, COUNT(DISTINCT user_id) AS n FROM user_interactions "
        "WHERE created_at > NOW() - make_interval(days => %(days)s) GROUP BY product_id "
        "HAVING COUNT(DISTINCT user_id) >= 2",
        {"days": POPULARITY_DAYS},
    )
    top = max((r["n"] for r in rows), default=0)
    return {r["product_id"]: r["n"] / top for r in rows} if top else {}


def _price_closeness(a: float, b: float) -> float:
    """1 for the same price, 0.5 when one costs twice as much, towards 0 beyond."""
    return min(a, b) / max(a, b)


def _result(row: dict, score: float, reasons: list[str]) -> dict:
    return {
        **product_dict(row),
        "relevance": {"score": round(min(1.0, max(0.0, score)) * 100, 1), "matched": reasons, "unmatched": []},
    }


def _pick(scored: list[tuple], limit: int, per_category: int) -> list[tuple]:
    """Best first, but no category takes more than `per_category` places while others are waiting."""
    scored = sorted(scored, key=lambda s: (-s[0], s[1]["id"]))
    chosen, skipped, used = [], [], {}
    for item in scored:
        slug = item[1]["category_slug"]
        if used.get(slug, 0) < per_category:
            used[slug] = used.get(slug, 0) + 1
            chosen.append(item)
        else:
            skipped.append(item)
    return sorted((chosen + skipped)[:limit], key=lambda s: (-s[0], s[1]["id"]))


def similar_products(product_id: int, limit: int) -> list[dict]:
    base = tfidf_index.rows[tfidf_index.row_by_id[product_id]]
    text = tfidf_index.product_similarity(product_id)
    candidates = [
        (i, r) for i, r in enumerate(tfidf_index.rows)
        if r["id"] != product_id and r["category_slug"] == base["category_slug"] and r["is_available"]
    ]
    top_text = max((float(text[i]) for i, _ in candidates), default=0) or 1.0
    base_features = set(base["features"] or [])
    scored = []
    for i, row in candidates:
        features = set(row["features"] or [])
        shared = base_features & features
        overlap = len(shared) / len(base_features | features) if base_features | features else 0.0
        closeness = _price_closeness(float(row["price"]), float(base["price"]))
        same_brand = bool(base["brand"]) and row["brand"] == base["brand"]
        score = 0.45 * float(text[i]) / top_text + 0.25 * overlap + 0.20 * closeness + 0.10 * same_brand
        reasons = []
        if same_brand:
            reasons.append(f"also {row['brand']}")
        if closeness >= 0.85:
            reasons.append("similar price")
        reasons += sorted(shared)[:2]
        scored.append((score, row, reasons or [f"also in {row['category_name']}"]))
    scored.sort(key=lambda s: (-s[0], s[1]["id"]))
    return [_result(row, score, reasons) for score, row, reasons in scored[:limit]]


def related_products(product_id: int, limit: int, popular: dict[int, float]) -> list[dict]:
    base = tfidf_index.rows[tfidf_index.row_by_id[product_id]]
    wanted = COMPLEMENTS.get(base["category_slug"], [])
    platforms = GAMING_PLATFORMS.get(base["category_slug"])
    base_features = set(base["features"] or [])
    if not wanted:
        return []
    scored = []
    for row in tfidf_index.rows:
        if row["category_slug"] not in wanted or not row["is_available"]:
            continue
        if platforms and row["category_slug"] == "gaming" and row["specifications"].get("platform") not in platforms:
            continue
        same_brand = bool(base["brand"]) and row["brand"] == base["brand"]
        shared = sorted(base_features & set(row["features"] or []))
        # Accessories should not cost more than the product itself.
        affordable = min(1.0, float(base["price"]) / float(row["price"]))
        order = 1 - wanted.index(row["category_slug"]) / len(wanted)
        score = (0.30 * same_brand + 0.25 * affordable + 0.20 * bool(shared) + 0.15 * order
                 + 0.10 * popular.get(row["id"], 0))
        reasons = [f"goes with {base['category_name'].lower()}"]
        if same_brand:
            reasons.append(f"also {row['brand']}")
        scored.append((score, row, reasons + shared[:1]))
    return [_result(row, score, reasons) for score, row, reasons in _pick(scored, limit, math.ceil(limit / len(wanted)))]


def personal_products(profile: dict, limit: int, popular: dict[int, float]) -> list[dict]:
    rows = tfidf_index.rows
    by_id = {r["id"]: r for r in rows}
    seen = {int(pid): w for pid, w in profile["products"].items() if int(pid) in by_id}
    hidden = set(seen) | set(profile["purchased"])  # suggest something new

    content = np.zeros(len(rows))
    best_source = np.full(len(rows), -1)
    if seen:
        ids = list(seen)
        contributions = np.vstack([seen[pid] * tfidf_index.product_similarity(pid) for pid in ids])
        content = contributions.sum(axis=0)
        best_source = np.array(ids)[contributions.argmax(axis=0)]
    usual_price = sum(float(by_id[p]["price"]) * w for p, w in seen.items()) / sum(seen.values()) if seen else None

    candidates = [
        (i, r) for i, r in enumerate(rows)
        if r["is_available"] and r["id"] not in hidden
        and (profile["max_price"] is None or float(r["price"]) <= profile["max_price"])
    ]
    top_content = max((content[i] for i, _ in candidates), default=0) or 1.0

    scored = []
    for i, row in candidates:
        slug, brand = row["category_slug"], (row["brand"] or "").lower()
        category, brand_interest = profile["categories"].get(slug, 0.0), profile["brands"].get(brand, 0.0)
        text = float(content[i]) / top_content
        behaviour = profile["behaviour_share"]
        popular_score = popular.get(row["id"], 0.0)
        price = _price_closeness(float(row["price"]), usual_price) if usual_price else 0.0
        score = (0.40 * behaviour * text + 0.25 * category + 0.15 * brand_interest
                 + 0.10 * popular_score + 0.10 * behaviour * price)

        reasons = []
        if slug in profile["saved_categories"] or brand in profile["saved_brands"]:
            reasons.append("matches your saved preferences")
        if text >= 0.5:
            reasons.append(f"similar to {by_id[int(best_source[i])]['name']}")
        if not reasons and category >= 0.3:
            reasons.append(f"you looked for {row['category_name'].lower()}")
        if not reasons and brand_interest >= 0.3:
            reasons.append(f"you looked at {row['brand']}")
        if popular_score >= 0.5:
            reasons.append("popular right now")
        scored.append((score, row, reasons or ["you may also like"]))
    return [_result(row, score, reasons) for score, row, reasons in _pick(scored, limit, math.ceil(limit / 2))]


def popular_products(limit: int, popular: dict[int, float], max_price: float | None) -> list[dict]:
    """For new customers: most viewed products, spread over the categories."""
    rows = [r for r in tfidf_index.rows if r["is_available"] and (max_price is None or float(r["price"]) <= max_price)]
    newest = {r["id"]: n for n, r in enumerate(sorted(rows, key=lambda r: (r["created_at"], r["id"])), start=1)}
    scored = [
        (0.9 * popular.get(r["id"], 0.0) + 0.1 * newest[r["id"]] / len(rows), r,
         ["popular right now"] if popular.get(r["id"]) else ["from our catalogue"])
        for r in rows
    ]
    categories = len({r["category_slug"] for r in rows}) or 1
    return [_result(row, score, reasons) for score, row, reasons in _pick(scored, limit, math.ceil(limit / categories))]


class RecommendationAgent(BaseAgent):
    key = "recommendation"
    name = "Recommendation Agent"
    module = "Smart Recommendations"
    technique = "Content-based filtering: TF-IDF similarity + weighted preferences (scikit-learn)"
    description = "Suggests similar and related products, and personal recommendations from the preference profile."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        task_input = state["input"]
        limit = task_input.get("limit", 8)
        tfidf_index.ensure_fresh()
        popular = popularity()

        if task_input["mode"] == "similar":
            product_id = task_input["product_id"]
            if product_id not in tfidf_index.row_by_id:
                raise ValueError(f"Product {product_id} is not in the published catalogue.")
            return {
                "strategy": "similar",
                "results": similar_products(product_id, limit),
                "related": related_products(product_id, limit, popular),
            }

        profile = state["profile"]
        if profile["is_empty"]:
            return {"strategy": "popular", "results": popular_products(limit, popular, profile["max_price"]), "related": []}
        return {"strategy": "personal", "results": personal_products(profile, limit, popular), "related": []}

    def input_summary(self, state):
        task_input = state["input"]
        return {"mode": task_input["mode"], "product_id": task_input.get("product_id"), "limit": task_input.get("limit")}

    def output_summary(self, update):
        def names(items):
            return [f"{r['name']} ({r['relevance']['score']}): {', '.join(r['relevance']['matched'])}" for r in items[:5]]

        return {"strategy": update["strategy"], "top_results": names(update["results"]), "related": names(update["related"])}

    def message(self, update):
        return f"Selected {len(update['results'])} product(s) with the {update['strategy']} strategy."
