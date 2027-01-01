"""
Product Knowledge Agent (AI Shopping Assistant).

Technique: RULE-BASED lookup in the product's database row and a fixed
glossary. It answers questions about products, compares products and explains
technical terms. A detail missing from a listing is reported as missing.
"""
from __future__ import annotations

from app.agents.base import BaseAgent
from app.assistant import knowledge
from app.orchestration.trace import TraceRecorder
from app.search.ranker import tfidf_index


class ProductKnowledgeAgent(BaseAgent):
    key = "product_knowledge"
    name = "Product Knowledge Agent"
    module = "AI Shopping Assistant"
    technique = "Rule-based lookup in catalogue data and a glossary"
    description = "Answers questions about products, compares them and explains technical terms."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        d = state["dialogue"]
        if state["intent"] == "explain":
            return {"facts": {"answers": [f"{title}: {text}" for title, text in d["terms"]]}}

        products = [tfidf_index.rows[tfidf_index.row_by_id[i]] for i in d["targets"]]
        if state["intent"] == "compare":
            return {"facts": {"comparison": knowledge.compare(products)}}

        answers = []
        for product in products:
            lines = [knowledge.answer_spec(product, s) for s in d["spec_checks"]]
            lines += [knowledge.answer_aspect(product, a) for a in d["aspects"]]
            lines += [knowledge.answer_feature(product, f) for f in d["features"]]
            answers.append("\n".join(lines) if lines else knowledge.overview(product))
        return {"facts": {"answers": answers}}

    def input_summary(self, state):
        d = state["dialogue"]
        return {"intent": state["intent"], "products": d["targets"], "aspects": d["aspects"] + d["features"]}

    def output_summary(self, update):
        return update["facts"]

    def message(self, update):
        facts = update["facts"]
        if "comparison" in facts:
            return f"Compared {len(facts['comparison']['strengths'])} products."
        return f"Looked up {len(facts['answers'])} answer(s)."
