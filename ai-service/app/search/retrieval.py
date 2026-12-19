"""
Candidate retrieval from PostgreSQL (normal database logic, not AI).

Applies HARD constraints in SQL (category, price range, brand, required
features, availability) and, when needed, a text condition using
PostgreSQL full-text search over the expanded search terms, or trigram
similarity for misspellings. Every value is passed as a query parameter.

The products returned here are then ranked by app.search.ranker.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app import db

MAX_CANDIDATES = 500


@dataclass
class SearchPlan:
    category: str | None = None
    min_price: float | None = None
    max_price: float | None = None
    brands: list[str] = field(default_factory=list)
    required_features: list[str] = field(default_factory=list)
    in_stock_only: bool = False
    # Text matching
    text_terms: list[str] = field(default_factory=list)
    require_text: bool = False
    fuzzy_text: str | None = None  # raw text for trigram (typo-tolerant) matching

    def describe(self) -> dict:
        return {k: v for k, v in self.__dict__.items() if v not in (None, [], False)}


PRODUCT_COLUMNS = """
  p.id, p.name, p.slug, p.description, p.brand, p.price, p.currency, p.features,
  p.specifications, p.stock_quantity, p.is_available, p.image_url, p.created_at,
  c.slug AS category_slug, c.name AS category_name
"""


def retrieve(plan: SearchPlan) -> list[dict]:
    conditions: list[str] = ["p.status = 'published'"]  # drafts and removed listings stay hidden
    params: dict = {}

    if plan.category:
        conditions.append("c.slug = %(category)s")
        params["category"] = plan.category
    if plan.min_price is not None:
        conditions.append("p.price >= %(min_price)s")
        params["min_price"] = plan.min_price
    if plan.max_price is not None:
        conditions.append("p.price <= %(max_price)s")
        params["max_price"] = plan.max_price
    if plan.brands:
        conditions.append("LOWER(p.brand) = ANY(%(brands)s)")
        params["brands"] = [b.lower() for b in plan.brands]
    if plan.required_features:
        conditions.append("p.features @> %(required_features)s")
        params["required_features"] = [f.lower() for f in plan.required_features]
    if plan.in_stock_only:
        conditions.append("p.is_available")

    text_clauses = []
    if plan.text_terms:
        params["terms"] = plan.text_terms
        # Full-text: any expanded term matches the weighted search_vector
        text_clauses.append(
            "EXISTS (SELECT 1 FROM unnest(%(terms)s::text[]) AS t(term) "
            "WHERE p.search_vector @@ plainto_tsquery('english', t.term))"
        )
        # Exact feature tag match (e.g. 'noise cancelling')
        text_clauses.append("p.features && %(terms)s::text[]")
    if plan.fuzzy_text:
        params["fuzzy"] = plan.fuzzy_text
        # Trigram similarity tolerates typos ("samsng galxy" -> "Samsung Galaxy")
        text_clauses.append("word_similarity(%(fuzzy)s, LOWER(p.name)) >= 0.45")
        text_clauses.append("similarity(LOWER(p.name), %(fuzzy)s) >= 0.25")

    if plan.require_text and text_clauses:
        conditions.append("(" + " OR ".join(text_clauses) + ")")

    where = "WHERE " + " AND ".join(conditions)
    sql = (
        f"SELECT {PRODUCT_COLUMNS} FROM products p JOIN categories c ON c.id = p.category_id "
        f"{where} ORDER BY p.id LIMIT {MAX_CANDIDATES}"
    )
    return db.fetch_all(sql, params)
