"""
Query Relaxation Agent (Intelligent Product Search).

Technique: rule-based relaxation ladder.

Runs only when the Orchestrator sees too few results. Each run applies the
next applicable step, then control returns to the Product Search Agent:

  natural-language query               keyword query
  1. drop_brand    (brand from query)   1. fuzzy_text (typo-tolerant match)
  2. widen_price   (budget +/- 25%)
  3. drop_category (category -> soft)
  4. fuzzy_text

Filters chosen explicitly in the UI are NEVER relaxed. Every relaxation is
reported to the user (e.g. "Budget widened to PKR 250,000").
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder


def _done(state: dict, action: str) -> bool:
    return any(r["action"] == action for r in state.get("relaxations", []))


def next_relaxation(state: dict) -> dict | None:
    """Return the next relaxation step that applies, or None."""
    task_input = state.get("input") or {}
    filters = task_input.get("filters") or {}
    req = state.get("requirements") or {}
    natural = state.get("query_type") == "natural"
    query = (task_input.get("query") or "").strip()

    if natural:
        if req.get("brands") and not filters.get("brands") and not _done(state, "drop_brand"):
            return {"action": "drop_brand",
                    "description": f"Included brands other than {', '.join(req['brands'])}."}
        has_budget = req.get("max_price") is not None or req.get("min_price") is not None
        explicit_price = filters.get("min_price") is not None or filters.get("max_price") is not None
        if has_budget and not explicit_price and not _done(state, "widen_price"):
            new_max = round(req["max_price"] * 1.25) if req.get("max_price") is not None else None
            new_min = round(req["min_price"] * 0.75) if req.get("min_price") is not None else None
            parts = []
            if new_min is not None:
                parts.append(f"from PKR {new_min:,}")
            if new_max is not None:
                parts.append(f"up to PKR {new_max:,}")
            return {"action": "widen_price", "min_price": new_min, "max_price": new_max,
                    "description": f"Budget widened by 25% ({' '.join(parts)})."}
        if req.get("category") and not filters.get("category") and not _done(state, "drop_category"):
            return {"action": "drop_category",
                    "description": "Searched related products outside the detected category."}
    if query and not _done(state, "fuzzy_text"):
        return {"action": "fuzzy_text", "description": "Allowed approximate (typo-tolerant) name matches."}
    return None


class QueryRelaxationAgent(BaseAgent):
    key = "query_relaxation"
    name = "Query Relaxation Agent"
    module = "Intelligent Product Search"
    technique = "Rule-based relaxation ladder"
    description = "Relaxes query-derived constraints step by step when too few products match."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        step = next_relaxation(state)
        if step is None:
            raise RuntimeError("Relaxation was requested but no relaxation step applies.")
        return {
            "relaxations": [*state.get("relaxations", []), step],
            "relaxation_round": state.get("relaxation_round", 0) + 1,
        }

    def input_summary(self, state):
        return {"results_before": state.get("total", 0),
                "already_applied": [r["action"] for r in state.get("relaxations", [])]}

    def output_summary(self, update):
        return {"applied": update["relaxations"][-1], "round": update["relaxation_round"]}

    def message(self, update):
        return f"Round {update['relaxation_round']}: {update['relaxations'][-1]['description']}"
