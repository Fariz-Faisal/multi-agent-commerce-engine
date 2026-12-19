"""
The Orchestrator's and Result Aggregator's parts in the recommendation
workflow. They use the same agent keys as in the search workflow, because it
is the same agent doing the same kind of job for another task type.
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder


class RecommendationRouter(BaseAgent):
    key = "orchestrator"
    name = "Orchestrator"
    module = "AI Agent Coordination"
    technique = "Rule-based routing in a LangGraph state machine"
    description = "Routes recommendation tasks."
    record_completion = False  # logs a single ROUTED step instead

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        return {"next": "similar" if state["input"]["mode"] == "similar" else "personal"}

    def after_success(self, update, recorder, started_at, started_perf):
        target, reason = {
            "similar": ("recommendation", "A product was given, so no customer profile is needed."),
            "personal": ("preference_analysis", "Personal suggestions need the customer's preferences first."),
        }[update["next"]]
        recorder.record_instant(
            agent_key=self.key,
            event_type="ROUTED",
            message=f"{update['next'].upper()} recommendations -> routed to {target}. {reason}",
            output={"mode": update["next"], "next_agent": target},
        )


class RecommendationAggregator(BaseAgent):
    key = "result_aggregator"
    name = "Result Aggregator"
    module = "AI Agent Coordination"
    technique = "Deterministic aggregation of agent outputs"
    description = "Combines recommendation outputs."
    record_completion = False  # logs a single RESULT_COMBINED step instead

    TITLES = {
        "similar": "Similar products",
        "personal": "Recommended for you",
        "popular": "Popular products",
    }

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        strategy, results = state["strategy"], state["results"]
        profile = state.get("profile")
        return {
            "output": {
                "strategy": strategy,
                "title": self.TITLES[strategy],
                "message": f"{len(results)} recommendation(s) found.",
                "total": len(results),
                "basedOn": None if not profile or profile["is_empty"] else {
                    "categories": list(profile["categories"])[:3],
                    "brands": list(profile["brands"])[:3],
                    "maxPrice": profile["max_price"],
                },
                "results": results,
                "related": state["related"],
            }
        }

    def after_success(self, update, recorder, started_at, started_perf):
        out = update["output"]
        recorder.record(
            agent_key=self.key, event_type="RESULT_COMBINED", status="COMPLETED",
            message=f"Combined all agent outputs: {out['total']} recommendation(s), {len(out['related'])} related product(s).",
            started_at=started_at, started_perf=started_perf,
            output={"strategy": out["strategy"], "total": out["total"], "related": len(out["related"])},
        )
