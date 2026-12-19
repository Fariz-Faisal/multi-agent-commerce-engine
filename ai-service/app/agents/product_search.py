"""
Product Search Agent (Intelligent Product Search).

Techniques:
  * related-term expansion   - rule-based (search_synonyms vocabulary)
  * candidate retrieval      - SQL filters + PostgreSQL full-text / trigram search
  * relevance ranking        - scikit-learn TF-IDF cosine similarity
                               + rule-based requirement matching (Pandas)

It combines three inputs:
  1. explicit filters chosen in the UI     -> always HARD (never relaxed)
  2. requirements from the Query Understanding Agent
       natural mode: category / brand / price HARD, everything else SOFT
       keyword mode: everything SOFT (used for ranking only)
  3. relaxations applied by the Query Relaxation Agent
All products returned come from the database; nothing is invented.
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder
from app.search import ranker
from app.search.parser import QueryParser, normalize
from app.search.retrieval import SearchPlan, retrieve
from app.search.vocabulary import load_vocabulary, tokenize, STOPWORDS


def _applied(state: dict, action: str) -> bool:
    return any(r["action"] == action for r in state.get("relaxations", []))


class ProductSearchAgent(BaseAgent):
    key = "product_search"
    name = "Product Search Agent"
    module = "Intelligent Product Search"
    technique = "Synonym expansion + PostgreSQL retrieval + TF-IDF ranking (scikit-learn, Pandas)"
    description = "Expands related terms, retrieves matching products and ranks them by relevance."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        vocab = load_vocabulary()
        task_input = state.get("input") or {}
        query = (task_input.get("query") or "").strip()
        filters = task_input.get("filters") or {}
        natural = state.get("query_type") == "natural"

        # Keyword queries still get term recognition (for expansion and soft ranking).
        requirements = state.get("requirements") or QueryParser(vocab).parse(query).to_dict()
        if not natural:
            requirements = {**requirements, "min_price": None, "max_price": None, "specs": []}

        plan = SearchPlan(in_stock_only=bool(filters.get("in_stock_only")))
        soft_category, soft_brands = None, []

        # ---- category -------------------------------------------------
        if filters.get("category"):
            plan.category = filters["category"]
        elif requirements.get("category"):
            if natural and not _applied(state, "drop_category"):
                plan.category = requirements["category"]
            else:
                soft_category = requirements["category"]

        # ---- brand -----------------------------------------------------
        if filters.get("brands"):
            plan.brands = list(filters["brands"])
        elif requirements.get("brands"):
            if natural and not _applied(state, "drop_brand"):
                plan.brands = list(requirements["brands"])
            else:
                soft_brands = list(requirements["brands"])

        # ---- price (explicit filters and query budget are intersected) --
        min_price, max_price = requirements.get("min_price"), requirements.get("max_price")
        widen = next((r for r in state.get("relaxations", []) if r["action"] == "widen_price"), None)
        if widen:
            min_price, max_price = widen["min_price"], widen["max_price"]
        if filters.get("min_price") is not None:
            min_price = max(filters["min_price"], min_price or 0)
        if filters.get("max_price") is not None:
            max_price = min(filters["max_price"], max_price) if max_price is not None else filters["max_price"]
        plan.min_price, plan.max_price = min_price, max_price

        # ---- explicit feature filters are hard -------------------------
        plan.required_features = list(filters.get("features") or [])

        # ---- related-term expansion ------------------------------------
        expanded_terms = []
        terms: set[str] = set(requirements.get("keywords", []))
        for rec in requirements.get("recognized_terms", []):
            if rec["kind"] in ("category", "feature", "attribute"):
                related = vocab.related_terms(rec["canonical"])
                expanded_terms.append({"term": rec["term"], "canonical": rec["canonical"], "related": related})
                terms.update(related)
            elif rec["kind"] == "brand":
                terms.add(rec["canonical"].lower())
        if not natural:
            terms.update(t for t in tokenize(query) if t not in STOPWORDS)
        plan.text_terms = sorted(terms)

        # Text must match when nothing else narrows the search.
        narrowed = bool(plan.category or plan.brands)
        plan.require_text = bool(plan.text_terms) and (not natural or not narrowed)
        if (not natural and len(query.split()) <= 4) or _applied(state, "fuzzy_text"):
            plan.fuzzy_text = normalize(query) or None
            plan.require_text = plan.require_text or bool(plan.fuzzy_text)

        # ---- retrieve + rank -------------------------------------------
        candidates = retrieve(plan)
        checks = ranker.build_soft_requirements(requirements, soft_category, soft_brands)
        query_text = " ".join(
            [normalize(query)]
            + [r["canonical"] for r in requirements.get("recognized_terms", [])]
            + [vocab.categories.get(plan.category or soft_category or "", "")]
        )
        ranked_df = ranker.rank(
            candidates, query_text, checks, requirements.get("price_intent"), task_input.get("sort", "relevance")
        )
        results = [ranker.to_result(row) for _, row in ranked_df.iterrows()] if len(ranked_df) else []

        return {
            "plan": {**plan.describe(), "soft_category": soft_category, "soft_brands": soft_brands,
                     "soft_requirements": [c["label"] for c in checks],
                     # exact words recognized in the query (used by the UI to annotate the query)
                     "recognized_terms": requirements.get("recognized_terms", []),
                     # keyword mode: show which terms were recognized (all used as soft preferences)
                     "recognized": [] if natural else [
                         f"Recognized '{r['term']}' as {r['kind']} '{r['canonical']}' (preference, not a filter)"
                         for r in requirements.get("recognized_terms", [])
                     ]},
            "expanded_terms": expanded_terms,
            "results": results,
            "total": len(results),
        }

    def input_summary(self, state):
        return {
            "query": (state.get("input") or {}).get("query", ""),
            "query_type": state.get("query_type"),
            "filters": (state.get("input") or {}).get("filters") or {},
            "relaxations": [r["action"] for r in state.get("relaxations", [])],
        }

    def output_summary(self, update):
        return {
            "total": update["total"],
            "hard_constraints": {k: v for k, v in update["plan"].items()
                                 if k in ("category", "min_price", "max_price", "brands", "required_features", "in_stock_only")},
            "soft_requirements": update["plan"]["soft_requirements"],
            "expanded_terms": [f"{e['term']} -> {', '.join(e['related'])}" for e in update["expanded_terms"]],
            "top_results": [f"{r['name']} ({r['relevance']['score']})" for r in update["results"][:5]],
        }

    def message(self, update):
        return f"Retrieved and ranked {update['total']} product(s)."
