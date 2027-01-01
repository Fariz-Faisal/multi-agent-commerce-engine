"""
Search vocabulary (RULE-BASED, not machine learning).

Combines:
  * the search_synonyms table  -> alternative / related terms
                                  (mobile -> smartphone, bluetooth -> wireless)
  * the categories table       -> category names
  * distinct product brands    -> brand recognition
  * small static tables below  -> colors, stopwords, units

Loaded from PostgreSQL and cached for a short time, so new synonym rows
take effect without restarting the service.
"""
from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field

COLORS = {
    "black", "white", "silver", "gray", "grey", "blue", "green", "red", "pink",
    "purple", "gold", "yellow", "orange", "brown",
}
COLOR_ALIASES = {"grey": "gray", "space gray": "gray", "jet black": "black", "midnight": "black"}

# Words that carry no search meaning on their own.
STOPWORDS = {
    "a", "an", "the", "i", "me", "my", "we", "need", "want", "looking", "look", "for", "show",
    "find", "get", "give", "please", "some", "any", "with", "and", "or", "of", "in", "on", "to",
    "that", "has", "have", "having", "is", "are", "be", "good", "best", "great", "nice", "new",
    "buy", "under", "below", "less", "than", "within", "upto", "up", "max", "maximum", "above",
    "over", "more", "least", "min", "minimum", "between", "from", "around", "about", "approx",
    "rs", "pkr", "rupees", "price", "budget", "range", "cost", "costs", "which", "something",
    "can", "you", "recommend", "suggest", "like", "also", "very", "really", "should", "would",
    "it", "its", "this", "those", "these", "one", "ones", "but", "not", "only", "at", "by",
    "lac", "lakh", "lacs", "lakhs", "k", "thousand", "starting", "inch", "inches", "gb", "tb",
    "ram", "storage", "memory", "battery", "life", "hours", "hrs", "days", "mah", "mp", "hz",
    # Roman Urdu filler words common in Pakistani shopping queries
    "chahiye", "chahye", "chaiye", "mujhe", "mjhe", "muje", "koi", "ka", "ki", "ke", "ko", "se",
    "mein", "main", "wala", "wali", "wale", "hai", "hain", "tak", "andar", "dikhao", "batao",
    "bata", "do", "acha", "achi", "achay", "liye", "lye", "aur", "ya",
}


@dataclass(frozen=True)
class SynonymEntry:
    term: str
    canonical: str
    term_type: str  # category | feature | attribute | general
    category_slug: str | None


@dataclass
class Vocabulary:
    synonyms: dict[str, SynonymEntry] = field(default_factory=dict)
    categories: dict[str, str] = field(default_factory=dict)  # slug -> display name
    brands: dict[str, str] = field(default_factory=dict)      # lowercase -> display name
    max_phrase_words: int = 1

    @classmethod
    def build(cls, synonym_rows, category_rows, brand_rows) -> "Vocabulary":
        synonyms = {
            r["term"].lower(): SynonymEntry(
                term=r["term"].lower(),
                canonical=r["canonical_term"].lower(),
                term_type=r["term_type"],
                category_slug=r.get("category_slug"),
            )
            for r in synonym_rows
        }
        categories = {r["slug"]: r["name"] for r in category_rows}
        # Categories added later by an administrator are recognized by name
        # even before synonyms are written for them.
        with_terms = {e.category_slug for e in synonyms.values() if e.term_type == "category"}
        for slug, name in categories.items():
            term = name.lower()
            if slug not in with_terms and term not in synonyms:
                synonyms[term] = SynonymEntry(term=term, canonical=term, term_type="category", category_slug=slug)
        brands = {r["brand"].lower(): r["brand"] for r in brand_rows if r.get("brand")}
        longest = max(
            [len(t.split()) for t in synonyms] + [len(b.split()) for b in brands] + [1]
        )
        return cls(synonyms=synonyms, categories=categories, brands=brands, max_phrase_words=longest)

    # ------------------------------------------------------------------
    def related_terms(self, canonical: str) -> list[str]:
        """All terms that share a canonical concept (for query expansion)."""
        return sorted({e.term for e in self.synonyms.values() if e.canonical == canonical} | {canonical})

    def category_terms(self, slug: str) -> list[str]:
        """All words that mean a given category (used to describe matches)."""
        return sorted({e.term for e in self.synonyms.values() if e.category_slug == slug and e.term_type == "category"})


def tokenize(text: str) -> list[str]:
    """Lowercase word tokens; keeps tokens like '16gb', '5g', 'wh-1000xm5'."""
    return re.findall(r"[a-z0-9]+(?:[.\-][a-z0-9]+)*", text.lower())


# ----------------------------------------------------------------------
# Cached loader
# ----------------------------------------------------------------------
_cache: dict = {"vocab": None, "loaded_at": 0.0}
_lock = threading.Lock()


def load_vocabulary(force: bool = False) -> Vocabulary:
    from app import db
    from app.config import settings

    with _lock:
        fresh = time.time() - _cache["loaded_at"] < settings.vocabulary_cache_seconds
        if _cache["vocab"] is not None and fresh and not force:
            return _cache["vocab"]

        vocab = Vocabulary.build(
            db.fetch_all("SELECT s.term, s.canonical_term, s.term_type, c.slug AS category_slug FROM search_synonyms s LEFT JOIN categories c ON c.id = s.category_id"),
            db.fetch_all("SELECT slug, name FROM categories"),
            db.fetch_all("SELECT DISTINCT brand FROM products WHERE brand <> '' AND status = 'published'"),
        )
        _cache.update(vocab=vocab, loaded_at=time.time())
        return vocab
