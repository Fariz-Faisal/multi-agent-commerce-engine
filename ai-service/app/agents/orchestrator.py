"""
Orchestrator agent (AI Agent Coordination).

Technique: rule-based routing inside a LangGraph state machine.

It takes part in the workflow at two decision points:
  1. Entry ("orchestrator" node): validates the task and classifies the query
     as KEYWORD or NATURAL LANGUAGE, which decides whether the Query
     Understanding Agent runs.
  2. Review ("evaluate_results" node): after each search, decides whether the
     Query Relaxation Agent should run (too few results) or the Result
     Aggregator should finish the task.
Each decision is logged as a ROUTED step.
"""
from __future__ import annotations

import re

from app.agents.base import BaseAgent
from app.agents.query_relaxation import next_relaxation
from app.config import settings
from app.orchestration.trace import TraceRecorder

# Words / patterns that indicate a sentence-like request rather than keywords.
NATURAL_CUES = re.compile(
    r"\b(under|below|less than|above|over|more than|between|around|about|within|upto|up to|"
    r"with|without|for|need|want|looking|show|find|suggest|recommend|budget|cheap|cheapest|"
    r"affordable|best|good|lakh|lac|rs|pkr|ram|battery|inch|gb|mah)\b|\d"
)


class OrchestratorAgent(BaseAgent):
    key = "orchestrator"
    name = "Orchestrator"
    module = "AI Agent Coordination"
    technique = "Rule-based routing in a LangGraph state machine"
    description = "Validates tasks, classifies queries and routes work between specialized agents."

    def classify(self, query: str, mode: str) -> tuple[str, str]:
        if mode == "keyword":
            return "keyword", "Search mode was set to keyword by the request."
        if mode == "natural":
            return "natural", "Search mode was set to natural language by the request."
        if not query.strip():
            return "keyword", "No query text; browsing with filters only."
        words = query.split()
        cue = NATURAL_CUES.search(query.lower())
        if cue:
            return "natural", f"Detected natural-language cue '{cue.group(0)}'."
        if len(words) >= 4:
            return "natural", f"Query has {len(words)} words, treated as a sentence."
        return "keyword", f"Short query of {len(words)} word(s) without sentence cues."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        task_input = state.get("input") or {}
        query = (task_input.get("query") or "").strip()
        filters = task_input.get("filters") or {}
        has_filters = any(v not in (None, [], "", False) for v in filters.values())
        if not query and not has_filters:
            raise ValueError("A search needs query text or at least one filter.")

        query_type, reason = self.classify(query, task_input.get("mode", "auto"))
        return {"query_type": query_type, "routing_reason": reason, "relaxation_round": 0, "relaxations": []}

    def after_success(self, update, recorder, started_at, started_perf):
        next_agent = "query_understanding" if update["query_type"] == "natural" else "product_search"
        recorder.record_instant(
            agent_key=self.key,
            event_type="ROUTED",
            message=f"{update['query_type'].upper()} query -> routed to {next_agent}. {update['routing_reason']}",
            output={"query_type": update["query_type"], "reason": update["routing_reason"], "next_agent": next_agent},
        )

    def input_summary(self, state):
        return {"task_type": state.get("task_type"), "input": state.get("input")}

    def output_summary(self, update):
        return {"query_type": update["query_type"], "reason": update["routing_reason"]}

    def message(self, update):
        return f"Task validated; query classified as {update['query_type']}."


class ResultEvaluator(BaseAgent):
    """Second decision point of the Orchestrator (same agent key)."""

    key = "orchestrator"
    name = "Orchestrator (result review)"
    module = "AI Agent Coordination"
    technique = "Rule-based conditional routing"
    description = "Reviews search results and decides whether relaxation is needed."
    record_completion = False  # logs a single ROUTED step instead

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        total = state.get("total", 0)
        round_no = state.get("relaxation_round", 0)
        threshold = settings.min_results_before_relaxation
        relaxation = next_relaxation(state) if total < threshold else None

        if total < threshold and relaxation and round_no < settings.max_relaxation_rounds:
            decision, target = "relax", "query_relaxation"
            reason = f"Only {total} result(s) (< {threshold}); next relaxation: {relaxation['action']}."
        else:
            decision, target = "done", "result_aggregator"
            if total >= threshold:
                reason = f"{total} result(s) found; enough to finish."
            elif round_no >= settings.max_relaxation_rounds:
                reason = f"{total} result(s) after {round_no} relaxation round(s); limit reached."
            else:
                reason = f"{total} result(s); no further safe relaxation available."

        return {"next": decision, "_reason": reason, "_target": target, "_total": total}

    def after_success(self, update, recorder, started_at, started_perf):
        recorder.record(
            agent_key=self.key,
            event_type="ROUTED",
            status="COMPLETED",
            message=f"Result review: {update['_reason']} -> routed to {update['_target']}.",
            started_at=started_at,
            started_perf=started_perf,
            output={"decision": update["next"], "total": update["_total"], "next_agent": update["_target"]},
        )

    def message(self, update):
        return f"Reviewed results; decision: {update['next']}."
