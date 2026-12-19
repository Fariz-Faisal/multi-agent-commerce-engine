"""
Finding the products a customer talks about ("the second one", "iphone 16").

Rule-based: the words of the message are compared with the product names of
the published catalogue. A phrase identifies products only when few names
contain it and it is more than a brand or a category word.
"""
from __future__ import annotations

import re

from app.search.vocabulary import COLORS, STOPWORDS, Vocabulary, tokenize

MAX_MATCHES = 3
# Vocabulary words that are product lines: they may be part of a product name.
PRODUCT_LINES = {"iphone", "macbook", "airpods", "ipad", "gopro", "playstation", "ps5", "xbox", "nintendo"}
# Ordinary words that also occur in product names; alone they identify nothing.
COMMON = {"active", "digital", "edition", "essential", "generation", "lifestyle", "quantum", "series", "ultimate",
          "android", "crystal", "google", "mechanical", "bluetooth"}
UNIT_TOKEN = re.compile(r"^\d+(?:\.\d+)?(?:gb|tb|mah|mp|hz|k|g|inch|w)$")

ORDINALS = {"first": 0, "1st": 0, "second": 1, "2nd": 1, "third": 2, "3rd": 2, "fourth": 3, "4th": 3, "last": -1}


def _tokens(text: str) -> list[str]:
    return [t.replace("-", "") for t in tokenize(text)]


def _contains(name: list[str], run: list[str]) -> bool:
    return any(name[i:i + len(run)] == run for i in range(len(name) - len(run) + 1))


def find_mentions(text: str, rows: list[dict], vocab: Vocabulary) -> tuple[list[list[int]], str]:
    """
    Products named in the text. Returns one group of product ids per phrase
    (a phrase such as "playstation 5" can fit several models) and the text
    without those phrases.
    """
    tokens = _tokens(text)
    names = {r["id"]: _tokens(r["name"]) for r in rows}
    brand_words = {w for b in vocab.brands for w in _tokens(b)}
    models = {}
    for r in rows:
        brand = _tokens(r["brand"] or "")
        name = names[r["id"]]
        models[r["id"]] = name[len(brand):] if brand and name[:len(brand)] == brand else name
    generic = ({w for term in vocab.synonyms for w in _tokens(term)} | brand_words | COLORS | STOPWORDS) - PRODUCT_LINES

    def identifies(run: list[str]) -> bool:
        if any(m == run for m in models.values()) and not all(t in generic for t in run):
            return True
        if len(run) == 1:
            token = run[0]
            if UNIT_TOKEN.match(token) or token in generic or token in COMMON or token in PRODUCT_LINES:
                return False
            mixed = re.search(r"[a-z]", token) and re.search(r"\d", token)
            return bool(mixed) or (token.isalpha() and len(token) >= 6)
        return any(t not in generic and not t.isdigit() and not UNIT_TOKEN.match(t) for t in run)

    groups: list[tuple[int, list[int]]] = []  # (position in the message, product ids)
    used = [False] * len(tokens)
    for length in range(min(8, len(tokens)), 0, -1):
        for start in range(len(tokens) - length + 1):
            if any(used[start:start + length]):
                continue
            run = tokens[start:start + length]
            if not identifies(run):
                continue
            matches = [pid for pid, name in names.items() if _contains(name, run)]
            if not 1 <= len(matches) <= MAX_MATCHES:
                continue
            exact = [pid for pid in matches if models[pid] == run or names[pid] == run]
            matches = exact or sorted(matches, key=lambda pid: (len(names[pid]), pid))
            if not any(set(matches) & set(ids) for _, ids in groups):
                groups.append((start, matches))
            for i in range(start, start + length):
                used[i] = True
    groups.sort(key=lambda g: g[0])  # in the order they were mentioned
    return [ids for _, ids in groups], " ".join(t for t, u in zip(tokens, used) if not u)


def find_references(text: str, shown: list[int], focus: int | None) -> list[int]:
    """Products meant by 'the second one', 'it', 'these', given what was shown last."""
    if not shown and focus is None:
        return []
    ids: list[int] = []
    if shown:
        pair = re.search(r"\b(?:first|top) (two|2|three|3)\b", text)
        if pair:
            return shown[: 2 if pair.group(1) in ("two", "2") else 3]
        for word in re.findall(r"\b(" + "|".join(ORDINALS) + r")\b", text):
            index = ORDINALS[word]
            if index < len(shown) and shown[index] not in ids:
                ids.append(shown[index])
        if ids:
            return ids
        if re.search(r"\bboth\b", text):
            return shown[:2]
        if re.search(r"\b(them|these|those|they)\b", text):
            return shown[:3]
    if re.search(r"\b(it|its|this|that one)\b|\bthat\??$", text):
        return [focus if focus is not None else shown[0]]
    return []
