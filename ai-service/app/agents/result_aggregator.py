"""
Result Aggregator (AI Agent Coordination).

Technique: deterministic aggregation.
Combines the outputs of every agent that took part (routing decision,
extracted requirements, related terms, relaxations, ranked products) into
ONE unified response, and applies pagination.
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder


class ResultAggregatorAgent(BaseAgent):
    key = "result_aggregator"
    name = "Result Aggregator"
    module = "AI Agent Coordination"
    technique = "Deterministic aggregation of agent outputs"
    description = "Combines all agent outputs into one unified, paginated response."
    record_completion = False  # logs a single RESULT_COMBINED step instead

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        task_input = state.get("input") or {}
        limit = int(task_input.get("limit", 24))
        offset = int(task_input.get("offset", 0))
        results = state.get("results", [])
        total = state.get("total", 0)
        relaxations = state.get("relaxations", [])
        requirements = state.get("requirements")
        interpretations = (requirements or {}).get("interpretations") or state.get("plan", {}).get("recognized", [])

        if total == 0:
            message = "No products matched your search."
            suggestions = [
                "Check the spelling or use fewer words.",
                "Try a more general term, e.g. 'laptop' instead of a model name.",
                "Remove a filter or increase the price range.",
            ]
        elif relaxations:
            message = f"No exact matches, so the search was widened: {total} related product(s) found."
            suggestions = []
        else:
            message = f"{total} product(s) found."
            suggestions = []

        output = {
            "query": task_input.get("query", ""),
            "queryType": state.get("query_type"),
            "routingReason": state.get("routing_reason"),
            "understood": {
                "interpretations": interpretations,
                "recognizedTerms": state.get("plan", {}).get("recognized_terms", []),
                "requirements": {
                    k: requirements[k]
                    for k in ("category", "subtype", "min_price", "max_price", "brands", "features",
                              "specs", "color", "price_intent", "keywords")
                } if requirements else None,
            },
            "expandedTerms": state.get("expanded_terms", []),
            "appliedFilters": state.get("plan", {}),
            "relaxations": relaxations,
            "message": message,
            "suggestions": suggestions,
            "total": total,
            "limit": limit,
            "offset": offset,
            "results": results[offset: offset + limit],
        }
        return {"output": output}

    def after_success(self, update, recorder, started_at, started_perf):
        out = update["output"]
        recorder.record(
            agent_key=self.key,
            event_type="RESULT_COMBINED",
            status="COMPLETED",
            message=f"Combined all agent outputs into one response: {out['message']}",
            started_at=started_at,
            started_perf=started_perf,
            output={"total": out["total"], "returned": len(out["results"]), "relaxations": len(out["relaxations"])},
        )

    def input_summary(self, state):
        return {"total": state.get("total", 0), "relaxations": len(state.get("relaxations", []))}

    def output_summary(self, update):
        out = update["output"]
        return {"message": out["message"], "returned": len(out["results"]), "total": out["total"]}

    def message(self, update):
        return update["output"]["message"]
