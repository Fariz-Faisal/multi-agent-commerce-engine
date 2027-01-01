"""
Dialogue Understanding Agent (AI Shopping Assistant).

Technique: RULE-BASED intent detection plus the same requirement parser the
search uses. It reads the new message together with the conversation context
and decides what the customer wants:

  find       products that meet requirements (collected over several messages)
  similar    products like a given one
  recommend  personal suggestions without requirements
  question   facts about one or more products
  compare    differences between products
  explain    what a technical term means
  ask        a requirement is missing, so the assistant asks for it
  greeting / thanks / help / reset / service / unknown

Requirements are MERGED: "gaming laptop", then "under 200k", then "from HP"
together form one request.
"""
from __future__ import annotations

import re

from app.agents.base import BaseAgent
from app.assistant import knowledge
from app.assistant.products import find_mentions, find_references
from app.orchestration.trace import TraceRecorder
from app.search.parser import QueryParser, Requirements, normalize
from app.search.ranker import tfidf_index
from app.search.vocabulary import load_vocabulary

RESET = re.compile(r"\b(start over|start again|reset|new search|forget (that|it|everything))\b")
GREETING = re.compile(r"^(hi+|hello|hey|salam|assalam\w*|aoa|good (morning|afternoon|evening))\b")
THANKS = re.compile(r"\b(thanks|thank you|shukriya|thx)\b|^(ok|okay|great|bye|goodbye)\W*$")
HELP = re.compile(r"^help\b|\b(what can you do|how do(es)? (you|this) work|who are you)\b")
SERVICE = re.compile(r"\b(my order|place an? order|track (my |the |an )?(order|parcel)|refund|return policy|returns?|delivery|deliver|shipping|payment|"
                     r"cash on delivery|cod|warranty|complaint|installments?)\b")
COMPARE = re.compile(r"\b(compare|comparison|vs|versus|differences?|differ)\b|\bwhich\b.*\b(better|best)\b")
EXPLAIN = re.compile(r"^(what( i|')?s|what is|what are|what does|explain|define|meaning of|why do i need|do i need|tell me about)\b|\bmeans?\b")
SIMILAR = re.compile(r"\b(similar|alternatives?|something like|anything like|like (this|that|it|the))\b")
RECOMMEND = re.compile(r"\b(recommend|suggest|suggestions?|recommendations?|what should i (buy|get)|surprise me)\b")
QUESTION = re.compile(r"^(does|do|is|are|has|have|can|will|how|what|whats|what's|which|when|tell|give me details|details|more about|about)\b|\?\s*$")
CHEAPER = re.compile(r"\b(cheaper|less expensive|lower price|too expensive|too costly|too much)\b")
PRICIER = re.compile(r"\b(more expensive|higher end|something better|better ones?|better options?|upgrade)\b")
MORE = re.compile(r"^(please )?(show |give )?(me )?(some )?(more|others?|next)( (options|products|results|ones|of them|please))*\W*$"
                  r"|\b((something|anything) else|other options|more options)\b")
NO_BUDGET = re.compile(r"\b(no (budget|limit|price limit)|any (budget|price)|price does(n't| not) matter)\b")
ANY_BRAND = re.compile(r"\b(any brand|brand does(n't| not) matter|no preference)\b")
BARE_NUMBER = re.compile(r"^\D{0,12}(\d{4,8})\D{0,12}$")

# "camera" is also a product category, so for phones it is read as a wish.
PHONE = re.compile(r"\b(phones?|smartphones?|mobiles?|cellphones?)\b")
CAMERA_WISH = re.compile(r"\b(?:with |has |having )?(?:an? |the )?(?:(?:very |really )?(?:good|great|best|nice|better|decent|excellent) )?cameras?\b")
CAMERA_SPEC = {"key": "camera_mp", "op": ">=", "value": 50, "label": "50MP or better camera"}

PAGE = 4
PARSED_FIELDS = ("category", "subtype", "min_price", "max_price", "brands", "features", "specs", "color", "price_intent")


def has_constraints(req: dict) -> bool:
    return any(req.get(f) not in (None, [], "") for f in PARSED_FIELDS)


def merge_requirements(old: dict | None, new: dict) -> dict:
    """Add the requirements of a new message to those collected so far."""
    if not old or (new["category"] and old["category"] and new["category"] != old["category"]):
        return new  # a different kind of product starts a new request
    merged = {**old}
    for key in ("category", "subtype", "color", "price_intent"):
        merged[key] = new[key] or old[key]
    if new["min_price"] is not None or new["max_price"] is not None:
        merged["min_price"], merged["max_price"] = new["min_price"], new["max_price"]
    merged["brands"] = new["brands"] or old["brands"]
    merged["features"] = list(dict.fromkeys([*old["features"], *new["features"]]))
    changed = {s["key"] for s in new["specs"]}
    merged["specs"] = [s for s in old["specs"] if s["key"] not in changed] + new["specs"]
    replaced = {"brand"} if new["brands"] else set()
    kept = [t for t in old["recognized_terms"] if t["kind"] not in replaced]
    merged["recognized_terms"] = kept + [t for t in new["recognized_terms"] if t not in kept]
    merged["keywords"] = new["keywords"]
    return merged


class DialogueUnderstandingAgent(BaseAgent):
    key = "dialogue_understanding"
    name = "Dialogue Understanding Agent"
    module = "AI Shopping Assistant"
    technique = "Rule-based intent detection with conversation memory"
    description = "Works out what a chat message asks for, using the requirements and products mentioned earlier."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        task_input = state["input"]
        context = task_input.get("context") or {}
        tfidf_index.ensure_fresh()
        known = tfidf_index.row_by_id
        shown = [i for i in context.get("shown", []) if i in known]
        focus = context.get("focus") if context.get("focus") in known else None
        if task_input.get("product_id") in known:  # opened from a product page
            focus = task_input["product_id"]
            shown = shown or [focus]
        return self._understand(normalize(task_input["message"]), context, shown, focus, task_input)

    # ------------------------------------------------------------------
    def _understand(self, text: str, context: dict, shown: list[int], focus: int | None, task_input: dict) -> dict:
        vocab = load_vocabulary()
        parser = QueryParser(vocab)
        known = tfidf_index.row_by_id
        groups, rest = find_mentions(text, tfidf_index.rows, vocab)
        refs = find_references(text, shown, focus)
        old = context.get("requirements")
        question = bool(QUESTION.search(text))
        open_budget, any_brand = bool(NO_BUDGET.search(text)), bool(ANY_BRAND.search(text))
        wishes = ANY_BRAND.sub(" ", NO_BUDGET.sub(" ", text))  # these phrases are not requirements
        in_view = focus if focus is not None else (shown[0] if shown else None)
        about_camera = in_view is not None and tfidf_index.rows[known[in_view]]["category_slug"] != "cameras" and question
        about_phone = PHONE.search(text) or (old and old["category"] == "smartphones" and not question)
        camera_wish = bool(CAMERA_WISH.search(wishes)) and bool(about_camera or about_phone)
        parsed = parser.parse(CAMERA_WISH.sub(" ", wishes) if camera_wish else wishes).to_dict()
        if camera_wish and not question and not any(s["key"] == "camera_mp" for s in parsed["specs"]):
            parsed["specs"].append(dict(CAMERA_SPEC))
        aspects = knowledge.find_aspects(rest if groups else text)
        terms = knowledge.find_terms(text)
        base = {"shown": shown, "focus": focus, "requirements": old, "offset": 0, "targets": [], "aspects": [], "terms": [],
                "open_budget": open_budget or bool(context.get("open_budget")),
                "features": [], "spec_checks": []}

        def result(intent: str, **changes) -> dict:
            return {"intent": intent, "dialogue": {**base, **changes}}

        # ---- small talk and topics outside the catalogue
        if RESET.search(text):
            return result("reset", requirements=None, shown=[], focus=None, open_budget=False)
        if HELP.search(text):
            return result("help")
        if SERVICE.search(text):
            return result("service")

        # ---- products: comparison, alternatives, facts
        if COMPARE.search(text):
            targets = self._comparison_targets(groups, refs, shown, focus)
            if not groups and not refs and terms:
                return result("explain", terms=terms[:3])
            if len(targets) >= 2 and not (parsed["category"] and not groups and not refs):
                return result("compare", targets=targets[:3])
            if not has_constraints(parsed):
                return result("ask", ask="comparison")
        named = [pid for g in groups for pid in g]
        if SIMILAR.search(text) and (named or refs or focus):
            return result("similar", targets=[(named or refs or [focus])[0]])
        if EXPLAIN.search(text) and terms and not named and not refs and not (focus and re.search(r"\bthe\b", text)):
            return result("explain", terms=terms[:3])

        asks_price = parsed["min_price"] is not None or parsed["max_price"] is not None
        if named and not asks_price:
            return self._question(result, named[:3], aspects, parser.parse(rest).to_dict())
        if refs and not parsed["category"] and not CHEAPER.search(text) and (question or not has_constraints(parsed)):
            return self._question(result, refs[:3], aspects, parsed)
        if question and focus and not parsed["category"] and not asks_price and (aspects or parsed["features"] or parsed["specs"]):
            return self._question(result, [focus], aspects, parsed)

        # ---- refining the current request
        reference = tfidf_index.rows[tfidf_index.row_by_id[focus or shown[0]]] if (focus or shown) else None
        if reference and not asks_price and not parsed["category"]:
            price = float(reference["price"])
            # "cheaper" can follow a product page or a comparison, without an earlier search.
            request = old
            if not old or old["category"] != reference["category_slug"]:
                request = Requirements(original_query="", category=reference["category_slug"]).to_dict()
            if CHEAPER.search(text):
                return self._find(result, parser, merge_requirements(request, {**parsed, "min_price": None, "max_price": price - 1}), text, task_input)
            if PRICIER.search(text):
                return self._find(result, parser, merge_requirements(request, {**parsed, "min_price": price + 1, "max_price": None}), text, task_input)
        if old and MORE.search(text) and not has_constraints(parsed):
            return self._find(result, parser, old, text, task_input, offset=context.get("offset", 0) + PAGE)
        relaxed = dict(old) if old else None
        if relaxed and open_budget:
            relaxed.update(min_price=None, max_price=None)
        if relaxed and any_brand:
            relaxed.update(brands=[], recognized_terms=[t for t in relaxed["recognized_terms"] if t["kind"] != "brand"])
        if relaxed and (open_budget or any_brand):
            return self._find(result, parser, merge_requirements(relaxed, parsed), text, task_input)

        # ---- a (further) requirement
        number = BARE_NUMBER.match(text)
        if number and not asks_price and context.get("asked") == "budget":
            parsed["max_price"] = float(number.group(1))
        if RECOMMEND.search(text) and not has_constraints(parsed):
            return result("recommend")
        if has_constraints(parsed):
            if old and parsed["category"] and old["category"] and parsed["category"] != old["category"]:
                base["open_budget"] = False
            return self._find(result, parser, merge_requirements(old, parsed), text, task_input)

        if GREETING.search(text):
            return result("greeting")
        if THANKS.search(text):
            return result("thanks")
        return result("unknown")

    # ------------------------------------------------------------------
    @staticmethod
    def _comparison_targets(groups, refs, shown, focus) -> list[int]:
        if len(groups) == 1 and len(groups[0]) > 1 and not refs:
            return groups[0]  # "compare the playstation 5 models"
        targets = [g[0] for g in groups]
        targets += [r for r in refs if r not in targets]
        if len(targets) == 1 and focus and focus not in targets:
            targets.append(focus)
        if not targets:
            targets = shown[:2]
        return targets

    @staticmethod
    def _question(result, targets: list[int], aspects: list[str], parsed: dict) -> dict:
        checked = {s["key"] for s in parsed["specs"]}
        covered = {a[0] for a in knowledge.ASPECTS if checked & set(a[3])}
        features = [f for f in parsed["features"] if not (f == "long battery" and "battery" in aspects)
                    and not (f == "dedicated graphics" and "graphics" in aspects)]
        return result("question", targets=targets, focus=targets[0], aspects=[a for a in aspects if a not in covered],
                      features=features, spec_checks=parsed["specs"])

    @staticmethod
    def _find(result, parser: QueryParser, requirements: dict, text: str, task_input: dict, offset: int = 0) -> dict:
        if not requirements["category"] and not requirements["brands"]:
            return result("ask", ask="category", requirements=requirements)
        # Rewrite the explanation for the combined requirements.
        combined = Requirements(**{**requirements, "interpretations": [], "keywords": []})
        parser.describe(combined)
        requirements = combined.to_dict()
        words = [t["canonical"] for t in requirements["recognized_terms"]]
        understood = result("find", requirements=requirements, offset=offset)
        # Fields the Product Search and Query Relaxation agents read:
        return {
            **understood,
            "requirements": requirements,
            "query_type": "natural",
            "relaxations": [],
            "relaxation_round": 0,
            "input": {**task_input, "query": " ".join([text, *words]), "filters": {"in_stock_only": True}, "sort": "relevance"},
        }

    # ------------------------------------------------------------------
    def input_summary(self, state):
        context = state["input"].get("context") or {}
        return {"message": state["input"]["message"], "earlier_requirements": (context.get("requirements") or {}).get("interpretations", []),
                "products_shown": context.get("shown", [])}

    def output_summary(self, update):
        d = update["dialogue"]
        return {"intent": update["intent"], "requirements": (d["requirements"] or {}).get("interpretations", []),
                "products": d["targets"], "aspects": d["aspects"] + d["features"], "terms": [t[0] for t in d["terms"]]}

    def message(self, update):
        return f"Understood the message as: {update['intent']}."
