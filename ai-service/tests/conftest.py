"""
Pytest configuration.

* Parser/orchestrator unit tests use an in-memory vocabulary (no database).
* Workflow and API tests read the seeded database from DATABASE_URL
  (run `npm run db:setup` in backend/ first). The AI service never writes,
  so tests cannot change your data.
"""
import os

os.environ["AI_ENV"] = "test"
os.environ["AI_SERVICE_KEY"] = "test-internal-key"

import pytest  # noqa: E402

from app.search.vocabulary import Vocabulary  # noqa: E402


@pytest.fixture(scope="session")
def vocab() -> Vocabulary:
    synonyms = [
        ("mobile", "smartphone", "category", "smartphones"),
        ("phone", "smartphone", "category", "smartphones"),
        ("smartphone", "smartphone", "category", "smartphones"),
        ("laptop", "laptop", "category", "laptops"),
        ("laptops", "laptop", "category", "laptops"),
        ("notebook", "laptop", "category", "laptops"),
        ("headphones", "headphones", "category", "headphones"),
        ("earbuds", "earbuds", "category", "headphones"),
        ("earphones", "earbuds", "category", "headphones"),
        ("tv", "television", "category", "televisions"),
        ("smart tv", "television", "category", "televisions"),
        ("watch", "smartwatch", "category", "smartwatches"),
        ("ps5", "console", "category", "gaming"),
        ("wireless", "wireless", "feature", None),
        ("bluetooth", "wireless", "feature", None),
        ("anc", "noise cancelling", "feature", None),
        ("noise cancelling", "noise cancelling", "feature", None),
        ("good battery", "long battery", "feature", None),
        ("battery life", "long battery", "feature", None),
        ("gaming", "gaming", "feature", None),
        ("4k", "4k", "feature", None),
        ("5g", "5g", "feature", None),
        ("gps", "gps", "feature", None),
        ("cheap", "budget", "general", None),
        ("premium", "premium", "general", None),
    ]
    return Vocabulary.build(
        [{"term": t, "canonical_term": c, "term_type": k, "category_slug": s} for t, c, k, s in synonyms],
        [{"slug": s, "name": n} for s, n in [
            ("smartphones", "Smartphones"), ("laptops", "Laptops"), ("headphones", "Headphones & Earbuds"),
            ("televisions", "Televisions"), ("smartwatches", "Smartwatches"), ("gaming", "Gaming"),
        ]],
        [{"brand": b} for b in ["Samsung", "Apple", "Sony", "Zero Lifestyle", "HP"]],
    )


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def auth_headers():
    return {"X-Internal-Key": "test-internal-key"}
