"""
Query Understanding Agent (Intelligent Product Search).

Technique: RULE-BASED natural-language parsing (regex + vocabulary).
Turns a sentence such as
  "Show me gaming laptops under 200,000 with 16GB RAM"
into structured requirements that the Product Search Agent can use.
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder
from app.search.parser import QueryParser
from app.search.vocabulary import load_vocabulary


class QueryUnderstandingAgent(BaseAgent):
    key = "query_understanding"
    name = "Query Understanding Agent"
    module = "Intelligent Product Search"
    technique = "Rule-based natural-language parsing (regular expressions + synonym vocabulary)"
    description = "Extracts category, budget, specifications, features, brand and colour from a query."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        query = (state.get("input") or {}).get("query", "")
        requirements = QueryParser(load_vocabulary()).parse(query)
        return {"requirements": requirements.to_dict()}

    def input_summary(self, state):
        return {"query": (state.get("input") or {}).get("query", "")}

    def output_summary(self, update):
        req = update["requirements"]
        return {
            "interpretations": req["interpretations"],
            "category": req["category"],
            "min_price": req["min_price"],
            "max_price": req["max_price"],
            "brands": req["brands"],
            "features": req["features"],
            "specs": [s["label"] for s in req["specs"]],
            "color": req["color"],
            "keywords": req["keywords"],
        }

    def message(self, update):
        count = len(update["requirements"]["interpretations"])
        return f"Extracted {count} requirement(s) from the query."
