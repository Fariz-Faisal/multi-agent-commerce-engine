"""
Relevance ranking.

Two parts, both explainable:

1. TEXT SIMILARITY - statistical information retrieval with scikit-learn.
   Every product is turned into a TF-IDF vector (word unigrams+bigrams, plus
   character n-grams for typo tolerance). The query is vectorized the same
   way and compared with cosine similarity. This is a classical IR technique
   (vector space model), not a trained prediction model.

2. REQUIREMENT MATCHING - rule-based. Each soft requirement extracted from
   the query (specs such as "16GB RAM", colour, features, preferred category
   or brand, budget/premium preference) is checked against the product's
   structured attributes. The weighted share of satisfied requirements is the
   constraint score.

   final = 0.40 * text + 0.50 * constraints + 0.10 * availability
   (if there are no soft requirements: 0.85 * text + 0.15 * availability)

Pandas is used to assemble, score and sort the candidate table.
"""
from __future__ import annotations

import threading

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app import db
from app.search.retrieval import PRODUCT_COLUMNS

WEIGHTS = {"spec": 2.0, "feature": 1.5, "color": 1.0, "category": 2.0, "brand": 2.0, "price_intent": 1.0}

# Rule-based equivalences: a product "has" a feature if it is tagged with it
# OR its specifications clearly satisfy it.
FEATURE_EQUIVALENTS = {
    "wireless": lambda s: str(s.get("connectivity", "")).lower() == "wireless",
    "wired": lambda s: str(s.get("connectivity", "")).lower() == "wired",
    "noise cancelling": lambda s: s.get("noise_cancelling") is True,
    "long battery": lambda s: (
        _num(s.get("battery_hours")) >= 30
        or _num(s.get("battery_mah")) >= 5000
        or _num(s.get("battery_days")) >= 7
    ),
    "gps": lambda s: s.get("gps") is True,
    "4k": lambda s: str(s.get("resolution", s.get("video_resolution", ""))).lower() in ("4k", "5.3k", "8k"),
    "5g": lambda s: str(s.get("network", "")).lower() == "5g",
    "oled": lambda s: str(s.get("panel", "")).lower() == "oled",
}


def _num(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return float("-inf")


# ----------------------------------------------------------------------
# TF-IDF index over the whole catalog (rebuilt automatically when data changes)
# ----------------------------------------------------------------------
class TfidfIndex:
    def __init__(self):
        self._lock = threading.Lock()
        self._signature = None
        self.word_vectorizer = None
        self.char_vectorizer = None
        self.word_matrix = None
        self.char_matrix = None
        self.row_by_id: dict[int, int] = {}
        self.rows: list[dict] = []  # published products, same order as the matrix rows

    @staticmethod
    def document(row: dict) -> str:
        specs = row.get("specifications") or {}
        spec_words = " ".join(f"{k.replace('_', ' ')} {v}" for k, v in specs.items())
        return " ".join([
            row["name"], row["name"],  # name counted twice: most important field
            row.get("brand") or "",
            row.get("category_name") or "",
            " ".join(row.get("features") or []),
            row.get("description") or "",
            spec_words,
        ]).lower()

    def _current_signature(self):
        sig = db.fetch_one("SELECT COUNT(*) AS n, MAX(updated_at) AS t FROM products")
        return (sig["n"], sig["t"])

    def ensure_fresh(self) -> None:
        signature = self._current_signature()
        with self._lock:
            if signature == self._signature:
                return
            rows = db.fetch_all(
                f"SELECT {PRODUCT_COLUMNS} FROM products p JOIN categories c ON c.id = p.category_id "
                "WHERE p.status = 'published' ORDER BY p.id"
            )
            docs = [self.document(r) for r in rows]
            self.word_vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, stop_words="english")
            self.char_vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
            self.word_matrix = self.word_vectorizer.fit_transform(docs)
            self.char_matrix = self.char_vectorizer.fit_transform(docs)
            self.row_by_id = {r["id"]: i for i, r in enumerate(rows)}
            self.rows = rows
            self._signature = signature

    def similarity(self, query_text: str, product_ids: list[int]) -> np.ndarray:
        self.ensure_fresh()
        if not product_ids:
            return np.array([])
        word = cosine_similarity(self.word_vectorizer.transform([query_text]), self.word_matrix).ravel()
        char = cosine_similarity(self.char_vectorizer.transform([query_text]), self.char_matrix).ravel()
        scores = 0.7 * word + 0.3 * char
        # A product unpublished a moment ago is no longer indexed: no text similarity.
        return np.array([scores[self.row_by_id[pid]] if pid in self.row_by_id else 0.0 for pid in product_ids])

    def product_similarity(self, product_id: int) -> np.ndarray:
        """Cosine similarity of one product to every row of `rows`."""
        row = self.row_by_id[product_id]
        return cosine_similarity(self.word_matrix[row], self.word_matrix).ravel()

    @property
    def vocabulary_size(self) -> int:
        return len(self.word_vectorizer.vocabulary_) if self.word_vectorizer else 0


tfidf_index = TfidfIndex()


# ----------------------------------------------------------------------
# Requirement checks
# ----------------------------------------------------------------------
def build_soft_requirements(req: dict, soft_category: str | None, soft_brands: list[str]) -> list[dict]:
    """Turn parsed requirements into a list of weighted checks."""
    checks: list[dict] = []
    for spec in req.get("specs", []):
        checks.append({"kind": "spec", "weight": WEIGHTS["spec"], "label": spec["label"], "spec": spec})
    for feature in req.get("features", []):
        checks.append({"kind": "feature", "weight": WEIGHTS["feature"], "label": feature, "feature": feature})
    if req.get("color"):
        checks.append({"kind": "color", "weight": WEIGHTS["color"], "label": f"{req['color']} colour", "color": req["color"]})
    if soft_category:
        checks.append({"kind": "category", "weight": WEIGHTS["category"], "label": f"category {soft_category}", "category": soft_category})
    if soft_brands:
        checks.append({"kind": "brand", "weight": WEIGHTS["brand"], "label": f"brand {'/'.join(soft_brands)}",
                       "brands": [b.lower() for b in soft_brands]})
    return checks


def _spec_matches(spec: dict, specs: dict) -> bool:
    actual = specs.get(spec["key"])
    if actual is None:
        return False
    op, wanted = spec["op"], spec["value"]
    if op == ">=":
        return _num(actual) >= float(wanted)
    if op == "~":
        tolerance = 2.0 if float(wanted) >= 20 else 0.3
        return abs(_num(actual) - float(wanted)) <= tolerance
    if op == "in":
        return str(actual).lower() in [str(w).lower() for w in wanted]
    return False


def _check(check: dict, product: dict) -> bool:
    specs = product.get("specifications") or {}
    kind = check["kind"]
    if kind == "spec":
        return _spec_matches(check["spec"], specs)
    if kind == "feature":
        feature = check["feature"]
        if feature in (product.get("features") or []):
            return True
        rule = FEATURE_EQUIVALENTS.get(feature)
        return bool(rule and rule(specs))
    if kind == "color":
        return str(specs.get("color", "")).lower() == check["color"]
    if kind == "category":
        return product["category_slug"] == check["category"]
    if kind == "brand":
        return (product.get("brand") or "").lower() in check["brands"]
    return False


# ----------------------------------------------------------------------
# Ranking
# ----------------------------------------------------------------------
def rank(candidates: list[dict], query_text: str, checks: list[dict], price_intent: str | None, sort: str) -> pd.DataFrame:
    if not candidates:
        return pd.DataFrame()

    df = pd.DataFrame(candidates)
    sims = tfidf_index.similarity(query_text, df["id"].tolist()) if query_text.strip() else np.zeros(len(df))
    df["text_similarity"] = sims
    max_sim = float(sims.max()) if len(sims) else 0.0
    df["text_score"] = sims / max_sim if max_sim > 0 else 0.0

    matched_col, unmatched_col, constraint_scores = [], [], []
    total_weight = sum(c["weight"] for c in checks) + (WEIGHTS["price_intent"] if price_intent else 0)

    prices = df["price"].astype(float)
    price_pct = prices.rank(pct=True) if len(df) > 1 else pd.Series([0.5] * len(df))

    for idx, product in enumerate(candidates):
        matched, unmatched, score = [], [], 0.0
        for check in checks:
            if _check(check, product):
                matched.append(check["label"])
                score += check["weight"]
            else:
                unmatched.append(check["label"])
        if price_intent:
            pct = float(price_pct.iloc[idx])
            fit = (1 - pct) if price_intent == "budget" else pct
            score += WEIGHTS["price_intent"] * fit
            (matched if fit >= 0.5 else unmatched).append(f"{price_intent} price")
        matched_col.append(matched)
        unmatched_col.append(unmatched)
        constraint_scores.append(score / total_weight if total_weight else 0.0)

    df["matched"] = matched_col
    df["unmatched"] = unmatched_col
    df["constraint_score"] = constraint_scores
    df["availability_score"] = df["is_available"].astype(float)

    if total_weight:
        df["relevance"] = 0.40 * df["text_score"] + 0.50 * df["constraint_score"] + 0.10 * df["availability_score"]
    else:
        df["relevance"] = 0.85 * df["text_score"] + 0.15 * df["availability_score"]

    if sort == "price_asc":
        df = df.sort_values(["price", "relevance"], ascending=[True, False])
    elif sort == "price_desc":
        df = df.sort_values(["price", "relevance"], ascending=[False, False])
    elif sort == "name":
        df = df.sort_values("name")
    elif sort == "newest":
        df = df.sort_values(["created_at", "relevance"], ascending=[False, False])
    else:  # relevance
        df = df.sort_values(["relevance", "is_available", "price"], ascending=[False, False, True])
    return df.reset_index(drop=True)


def product_dict(row) -> dict:
    """A product as the API returns it."""
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "slug": row["slug"],
        "brand": row["brand"],
        "description": row["description"],
        "category": {"slug": row["category_slug"], "name": row["category_name"]},
        "price": float(row["price"]),
        "currency": row["currency"],
        "features": list(row["features"] or []),
        "specifications": row["specifications"] or {},
        "stockQuantity": int(row["stock_quantity"]),
        "isAvailable": bool(row["is_available"]),
        "imageUrl": row["image_url"],
    }


def to_result(row: pd.Series) -> dict:
    return {
        **product_dict(row),
        "relevance": {
            "score": round(float(row["relevance"]) * 100, 1),
            "textSimilarity": round(float(row["text_similarity"]), 4),
            "requirementMatch": round(float(row["constraint_score"]) * 100, 1),
            "matched": list(row["matched"]),
            "unmatched": list(row["unmatched"]),
        },
    }
