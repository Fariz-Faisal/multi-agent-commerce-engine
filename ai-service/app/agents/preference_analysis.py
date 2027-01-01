"""
Preference Analysis Agent (Smart Recommendations).

Technique: RULE-BASED weighting with time decay.
Turns what Express knows about a customer (products viewed or bought, recent
searches, saved preferences) into one preference profile:

  weight of an interaction = type weight x 0.5 ^ (age in days / 14)

The profile is rebuilt for every request, so recommendations change as soon
as the customer's behaviour or saved preferences change.
"""
from __future__ import annotations

from collections import defaultdict

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder
from app.search.parser import QueryParser
from app.search.ranker import tfidf_index
from app.search.vocabulary import load_vocabulary

TYPE_WEIGHTS = {"view": 1.0, "purchase": 3.0}
HALF_LIFE_DAYS = 14.0
SEARCH_WEIGHT = 1.0
SEARCH_DECAY = 0.85  # each older search counts a little less
EXPLICIT_WEIGHT = 4.0  # saved preferences count more than a few clicks


def _share(weights: dict[str, float]) -> dict[str, float]:
    """Scale so the strongest interest is 1."""
    top = max(weights.values(), default=0)
    return {k: round(v / top, 4) for k, v in sorted(weights.items(), key=lambda kv: -kv[1])} if top else {}


class PreferenceAnalysisAgent(BaseAgent):
    key = "preference_analysis"
    name = "Preference Analysis Agent"
    module = "Smart Recommendations"
    technique = "Rule-based interest weighting with time decay"
    description = "Builds a preference profile from viewed products, recent searches and saved preferences."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        signals = state["input"].get("signals") or {}
        tfidf_index.ensure_fresh()
        products = {r["id"]: r for r in tfidf_index.rows}
        vocab = load_vocabulary()

        categories: dict[str, float] = defaultdict(float)
        brands: dict[str, float] = defaultdict(float)
        product_weights: dict[int, float] = defaultdict(float)
        purchased: set[int] = set()

        for item in signals.get("interactions", []):
            if item["type"] == "purchase":
                purchased.add(item["product_id"])
            product = products.get(item["product_id"])
            if product is None:
                continue  # no longer sold
            weight = TYPE_WEIGHTS[item["type"]] * 0.5 ** (item["age_days"] / HALF_LIFE_DAYS)
            product_weights[product["id"]] += weight
            categories[product["category_slug"]] += weight
            if product["brand"]:
                brands[product["brand"].lower()] += weight

        parser = QueryParser(vocab)
        for position, query in enumerate(signals.get("searches", [])):
            parsed = parser.parse(query)
            weight = SEARCH_WEIGHT * SEARCH_DECAY ** position
            if parsed.category:
                categories[parsed.category] += weight
            for brand in parsed.brands:
                brands[brand.lower()] += weight

        saved = signals.get("preferences") or {}
        for slug in saved.get("categories", []):
            categories[slug] += EXPLICIT_WEIGHT
        for brand in saved.get("brands", []):
            brands[brand.lower()] += EXPLICIT_WEIGHT

        # With saved preferences, browsing gains influence only as evidence builds up:
        # one click must not outweigh what the customer told us.
        evidence = sum(product_weights.values())
        has_saved = bool(saved.get("categories") or saved.get("brands"))
        behaviour_share = evidence / (evidence + EXPLICIT_WEIGHT) if has_saved else 1.0

        profile = {
            "behaviour_share": round(behaviour_share, 4),
            "categories": _share(categories),
            "brands": _share(brands),
            "products": {pid: round(w, 4) for pid, w in product_weights.items()},
            "purchased": sorted(purchased),
            "saved_categories": list(saved.get("categories", [])),
            "saved_brands": [b.lower() for b in saved.get("brands", [])],
            "max_price": saved.get("max_price"),
        }
        profile["is_empty"] = not (categories or brands)
        return {"profile": profile}

    def input_summary(self, state):
        signals = state["input"].get("signals") or {}
        return {
            "interactions": len(signals.get("interactions", [])),
            "searches": signals.get("searches", []),
            "preferences": signals.get("preferences"),
        }

    def output_summary(self, update):
        p = update["profile"]
        return {"categories": p["categories"], "brands": p["brands"], "max_price": p["max_price"],
                "products_considered": len(p["products"])}

    def message(self, update):
        p = update["profile"]
        if p["is_empty"]:
            return "No preferences known yet; popular products will be used."
        top = [*list(p["categories"])[:2], *list(p["brands"])[:2]]
        return f"Built a preference profile. Strongest interests: {', '.join(top)}."
