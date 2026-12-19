"""
Natural-language requirement extraction.

THIS IS RULE-BASED NLP (regular expressions + vocabulary lookup), not a
machine-learning model and not an LLM. It is deterministic, explainable and
runs offline. Every value it extracts is listed in `interpretations` so the
user (and the viva panel) can see exactly how the query was understood.

Example
    "Show me gaming laptops under 200,000 with 16GB RAM"
 -> category=laptops, features=[gaming], max_price=200000,
    specs=[ram_gb >= 16]
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from app.search.vocabulary import COLOR_ALIASES, COLORS, STOPWORDS, Vocabulary, tokenize

# Sub-types inside a category, inferred from the canonical category term.
SUBTYPE_SPECS = {
    "earbuds": {"key": "type", "op": "in", "value": ["earbuds"], "label": "Earbuds"},
    "console": {"key": "device_type", "op": "in", "value": ["console", "handheld"], "label": "Console"},
    "controller": {"key": "device_type", "op": "in", "value": ["controller"], "label": "Controller"},
    "mouse": {"key": "device_type", "op": "in", "value": ["mouse"], "label": "Mouse"},
    "keyboard": {"key": "device_type", "op": "in", "value": ["keyboard"], "label": "Keyboard"},
}

HEADPHONE_TYPES = {
    "over-ear": "over-ear", "over ear": "over-ear", "on-ear": "on-ear", "on ear": "on-ear",
    "in-ear": "earbuds", "in ear": "earbuds",
}

# A number that is NOT followed by a unit (so "16gb" or "55 inch" is never read as a price).
_NUM = r"(\d+(?:\.\d+)?)"
_NOT_UNIT = r"(?!\s*(?:gb|tb|mah|mp|hz|inch|inches|in\b|\"|hours?|hrs?|h\b|days?|w\b|watt|k\b|%))"
_PRICE = _NUM + _NOT_UNIT
_CUR = r"(?:rs\.?|pkr|rupees)?\s*"


@dataclass
class Requirements:
    original_query: str
    category: str | None = None
    subtype: str | None = None
    min_price: float | None = None
    max_price: float | None = None
    brands: list[str] = field(default_factory=list)
    features: list[str] = field(default_factory=list)
    specs: list[dict] = field(default_factory=list)
    color: str | None = None
    price_intent: str | None = None  # "budget" | "premium"
    keywords: list[str] = field(default_factory=list)
    recognized_terms: list[dict] = field(default_factory=list)  # [{term, canonical, kind}]
    interpretations: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)

    @property
    def is_empty(self) -> bool:
        return not any([
            self.category, self.min_price, self.max_price, self.brands, self.features,
            self.specs, self.color, self.price_intent, self.keywords,
        ])


# ----------------------------------------------------------------------
# Step 1: normalize numbers  ("200,000" -> 200000, "15k" -> 15000, "1.5 lakh" -> 150000)
# ----------------------------------------------------------------------
def normalize(query: str) -> str:
    text = query.lower().strip()
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)          # 200,000 -> 200000
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)          # 1,500,000 (second pass)

    def lakh(m):
        return str(int(float(m.group(1)) * 100000))

    text = re.sub(r"\b" + _NUM + r"\s*(?:lakh|lakhs|lac|lacs)\b", lakh, text)

    def thousands(m):
        value, spaced = float(m.group(1)), bool(m.group(2))
        # "4k" / "8k" directly attached = video resolution, keep as is.
        if value < 10 and not spaced and value.is_integer():
            return m.group(0)
        return str(int(value * 1000))

    text = re.sub(r"\b" + _NUM + r"(\s*)k\b", thousands, text)
    text = re.sub(r"\b" + _NUM + r"\s*thousand\b", lambda m: str(int(float(m.group(1)) * 1000)), text)
    return re.sub(r"\s+", " ", text)


def _fmt_pkr(value: float) -> str:
    return f"PKR {value:,.0f}"


class QueryParser:
    def __init__(self, vocabulary: Vocabulary):
        self.vocab = vocabulary

    # ------------------------------------------------------------------
    def parse(self, query: str) -> Requirements:
        req = Requirements(original_query=query)
        text = normalize(query)
        text = self._extract_price(text, req)
        text = self._extract_specs(text, req)
        self._extract_terms(text, req)
        self._describe(req)
        return req

    # ------------------------------------------------------------------
    # Step 2: price constraints
    # ------------------------------------------------------------------
    def _extract_price(self, text: str, req: Requirements) -> str:
        patterns = [
            # between 50000 and 150000 / from 50000 to 150000
            (rf"\b(?:between|from)\s+{_CUR}{_PRICE}\s*(?:and|to|-)\s*{_CUR}{_PRICE}", "range"),
            # 50000 - 150000 / 50000 to 150000 (both numbers look like prices)
            (rf"\b{_CUR}(\d{{4,}}){_NOT_UNIT}\s*(?:-|to)\s*{_CUR}(\d{{4,}}){_NOT_UNIT}", "range"),
            (rf"\b(?:under|below|less than|within|max(?:imum)?|up ?to|not more than|cheaper than|lower than|budget(?: is| of)?)\s+{_CUR}{_PRICE}", "max"),
            (rf"<\s*{_CUR}{_PRICE}", "max"),
            (rf"\b(?:above|over|more than|at least|min(?:imum)?|starting(?: from| at)?)\s+{_CUR}{_PRICE}", "min"),
            (rf">\s*{_CUR}{_PRICE}", "min"),
            (rf"\b(?:around|about|approx(?:imately)?|near|roughly)\s+{_CUR}{_PRICE}", "around"),
            (rf"\b(?:rs\.?|pkr)\s*{_PRICE}|\b{_PRICE}\s*(?:rs|pkr|rupees)\b", "max"),
        ]
        for pattern, kind in patterns:
            match = re.search(pattern, text)
            if not match:
                continue
            numbers = [float(g) for g in match.groups() if g]
            if kind == "range" and len(numbers) == 2:
                req.min_price, req.max_price = sorted(numbers)
            elif kind == "max" and req.max_price is None:
                req.max_price = numbers[0]
            elif kind == "min" and req.min_price is None:
                req.min_price = numbers[0]
            elif kind == "around":
                req.min_price, req.max_price = round(numbers[0] * 0.85), round(numbers[0] * 1.15)
            text = text[: match.start()] + " " + text[match.end():]
        return text

    # ------------------------------------------------------------------
    # Step 3: technical specifications (units make these unambiguous)
    # ------------------------------------------------------------------
    def _extract_specs(self, text: str, req: Requirements) -> str:
        def add(key, op, value, label):
            if not any(s["key"] == key for s in req.specs):
                req.specs.append({"key": key, "op": op, "value": value, "label": label})

        # Order matters: the most specific patterns run first, and each match is
        # removed from the text so a number is never used twice
        # ("8gb ram 256gb storage" -> RAM 8, storage 256).
        rules = [
            (_NUM + r"\s*(?:gb|gig|gigs)\s*(?:of\s*)?(?:ram|memory)\b",
             lambda v: add("ram_gb", ">=", v, f"{v:g}GB RAM")),
            (_NUM + r"\s*gb\s*(?:of\s*)?(?:storage|ssd|rom|internal|space|hdd)\b",
             lambda v: add("storage_gb", ">=", v, f"{v:g}GB storage")),
            (_NUM + r"\s*tb\b(?:\s*(?:of\s*)?(?:storage|ssd|rom|internal|hdd))?",
             lambda v: add("storage_gb", ">=", v * 1024, f"{v:g}TB storage")),
            (r"\b(?:ram|memory)\s*(?:of\s*)?" + _NUM + r"\s*(?:gb|gig|gigs)\b",
             lambda v: add("ram_gb", ">=", v, f"{v:g}GB RAM")),
            # bare "128gb": large values are storage, small values are RAM
            (_NUM + r"\s*gb\b",
             lambda v: add("storage_gb", ">=", v, f"{v:g}GB storage") if v >= 64
             else add("ram_gb", ">=", v, f"{v:g}GB RAM")),
            (_NUM + r"\s*mah\b", lambda v: add("battery_mah", ">=", v, f"{v:g}mAh battery")),
            (_NUM + r"\s*(?:days?)\s*(?:of\s*)?battery\b",
             lambda v: add("battery_days", ">=", v, f"{v:g}+ days battery")),
            (r"\bbattery\s*(?:life\s*)?(?:of\s*)?" + _NUM + r"\s*days?\b",
             lambda v: add("battery_days", ">=", v, f"{v:g}+ days battery")),
            (_NUM + r"\s*(?:hours?|hrs?|h)\b(?:\s*(?:of\s*)?(?:battery|playback|playtime))?",
             lambda v: add("battery_hours", ">=", v, f"{v:g}+ hours battery")),
            (_NUM + r"\s*(?:inch|inches|in\b|\")",
             lambda v: add("screen_inches", "~", v, f'{v:g}" screen')),
            (_NUM + r"\s*mp\b", lambda v: add("camera_mp", ">=", v, f"{v:g}MP camera")),
            (_NUM + r"\s*hz\b", lambda v: add("refresh_rate_hz", ">=", v, f"{v:g}Hz display")),
        ]
        for pattern, action in rules:
            for match in list(re.finditer(pattern, text)):
                action(float(match.group(1)))
            text = re.sub(pattern, " ", text)
        return text

    # ------------------------------------------------------------------
    # Step 4: vocabulary terms (longest phrase first)
    # ------------------------------------------------------------------
    def _extract_terms(self, text: str, req: Requirements) -> None:
        tokens = tokenize(text)
        i = 0
        while i < len(tokens):
            consumed = 0
            for n in range(min(self.vocab.max_phrase_words, len(tokens) - i), 0, -1):
                phrase = " ".join(tokens[i:i + n])
                if self._match_phrase(phrase, req):
                    consumed = n
                    break
            if consumed:
                i += consumed
                continue
            token = tokens[i]
            if token not in STOPWORDS and not token.replace(".", "").isdigit() and len(token) > 1:
                req.keywords.append(token)
            i += 1

    def _match_phrase(self, phrase: str, req: Requirements) -> bool:
        if phrase in self.vocab.brands:
            brand = self.vocab.brands[phrase]
            if brand not in req.brands:
                req.brands.append(brand)
            req.recognized_terms.append({"term": phrase, "canonical": brand, "kind": "brand"})
            return True

        if phrase in COLORS or phrase in COLOR_ALIASES:
            req.color = req.color or COLOR_ALIASES.get(phrase, phrase)
            req.recognized_terms.append({"term": phrase, "canonical": req.color, "kind": "color"})
            return True

        if phrase in HEADPHONE_TYPES:
            spec = {"key": "type", "op": "in", "value": [HEADPHONE_TYPES[phrase]], "label": phrase.replace(" ", "-")}
            if not any(s["key"] == "type" for s in req.specs):
                req.specs.append(spec)
            req.category = req.category or "headphones"
            req.recognized_terms.append({"term": phrase, "canonical": spec["label"], "kind": "attribute"})
            return True

        entry = self.vocab.synonyms.get(phrase)
        if not entry:
            return False

        req.recognized_terms.append({"term": phrase, "canonical": entry.canonical, "kind": entry.term_type})
        if entry.term_type == "category":
            if req.category is None:
                req.category = entry.category_slug
            if entry.canonical in SUBTYPE_SPECS and req.subtype is None and entry.category_slug == req.category:
                req.subtype = entry.canonical
                spec = SUBTYPE_SPECS[entry.canonical]
                if not any(s["key"] == spec["key"] for s in req.specs):
                    req.specs.append({**spec, "source": "subtype"})
        elif entry.term_type in ("feature", "attribute"):
            if entry.canonical not in req.features:
                req.features.append(entry.canonical)
        elif entry.canonical in ("budget", "premium"):
            req.price_intent = req.price_intent or entry.canonical
        return True

    # ------------------------------------------------------------------
    # Step 5: human-readable explanation of what was understood
    # ------------------------------------------------------------------
    def _describe(self, req: Requirements) -> None:
        out = req.interpretations
        if req.category:
            out.append(f"Category: {self.vocab.categories.get(req.category, req.category)}")
        if req.subtype:
            out.append(f"Type: {req.subtype}")
        if req.brands:
            out.append(f"Brand: {', '.join(req.brands)}")
        if req.min_price is not None and req.max_price is not None:
            out.append(f"Price: {_fmt_pkr(req.min_price)} - {_fmt_pkr(req.max_price)}")
        elif req.max_price is not None:
            out.append(f"Price: up to {_fmt_pkr(req.max_price)}")
        elif req.min_price is not None:
            out.append(f"Price: from {_fmt_pkr(req.min_price)}")
        if req.price_intent:
            out.append(f"Preference: {req.price_intent} options")
        for spec in req.specs:
            if spec.get("source") != "subtype":
                out.append(f"Specification: {spec['label']}")
        if req.color:
            out.append(f"Color: {req.color}")
        if req.features:
            out.append(f"Features: {', '.join(req.features)}")
        if req.keywords:
            out.append(f"Other keywords: {', '.join(req.keywords)}")
