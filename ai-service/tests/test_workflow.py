"""
AI Agent Coordination + Intelligent Product Search: full LangGraph workflow
against the seeded database.
"""
import pytest

from app import db
from app.agents.orchestrator import OrchestratorAgent
from app.orchestration.runner import UnknownTaskType, registry, run_task

VALID_EVENTS = {"TASK_RECEIVED", "ROUTED", "AGENT_STARTED", "AGENT_COMPLETED", "AGENT_FAILED",
                "RESULT_COMBINED", "TASK_COMPLETED", "TASK_FAILED"}


def search(query="", **kwargs):
    task_input = {"query": query, "mode": kwargs.pop("mode", "auto"), "filters": kwargs.pop("filters", {}),
                  "sort": kwargs.pop("sort", "relevance"), "limit": kwargs.pop("limit", 60),
                  "offset": kwargs.pop("offset", 0)}
    return run_task("product_search", task_input, task_id=1)


def events(result):
    return [(s["agent_key"], s["event_type"]) for s in result["trace"]]


# ---------------------------------------------------------------- orchestrator routing
@pytest.mark.parametrize("query,mode,expected", [
    ("wireless headphones", "auto", "keyword"),
    ("samsung", "auto", "keyword"),
    ("laptop under 100000", "auto", "natural"),
    ("I need a phone for my mother", "auto", "natural"),
    ("16gb laptop", "auto", "natural"),
    ("laptop under 100000", "keyword", "keyword"),
    ("laptop", "natural", "natural"),
])
def test_orchestrator_classification(query, mode, expected):
    assert OrchestratorAgent().classify(query, mode)[0] == expected


def test_keyword_route_skips_query_understanding():
    result = search("wireless headphones")
    assert result["status"] == "COMPLETED"
    assert "query_understanding" not in result["agents_involved"]
    assert events(result)[:3] == [
        ("orchestrator", "AGENT_COMPLETED"), ("orchestrator", "ROUTED"), ("product_search", "AGENT_COMPLETED")]


def test_natural_route_uses_query_understanding_and_shares_requirements():
    result = search("Show me gaming laptops under 200,000 with 16GB RAM")
    assert result["agents_involved"][:3] == ["orchestrator", "query_understanding", "product_search"]
    # Requirements produced by one agent were used by the next (shared state)
    search_step = next(s for s in result["trace"] if s["agent_key"] == "product_search")
    assert search_step["output"]["hard_constraints"]["category"] == "laptops"
    assert search_step["output"]["hard_constraints"]["max_price"] == 200000
    assert "16GB RAM" in search_step["output"]["soft_requirements"]


def test_trace_is_complete_and_valid():
    result = search("Show me gaming laptops under 200,000 with 16GB RAM")
    assert events(result)[-1] == ("result_aggregator", "RESULT_COMBINED")
    for step in result["trace"]:
        assert step["event_type"] in VALID_EVENTS
        assert step["status"] in {"COMPLETED", "FAILED"}
        assert step["duration_ms"] >= 0
        assert step["started_at"] <= step["completed_at"]
    assert result["duration_ms"] > 0


# ---------------------------------------------------------------- search results
def test_proposal_example_returns_correct_products():
    out = search("Show me gaming laptops under 200,000 with 16GB RAM")["output"]
    assert all(p["category"]["slug"] == "laptops" and p["price"] <= 200000 for p in out["results"])
    top = out["results"][0]
    assert top["specifications"]["ram_gb"] >= 16 and "gaming" in top["features"]
    assert top["relevance"]["unmatched"] == []
    assert out["understood"]["interpretations"]


def test_ranking_puts_full_matches_first():
    results = search("Show me gaming laptops under 200,000 with 16GB RAM")["output"]["results"]
    full = [len(p["relevance"]["unmatched"]) == 0 for p in results]
    assert full == sorted(full, reverse=True)  # all full matches before partial ones
    scores = [p["relevance"]["score"] for p in results]
    assert scores == sorted(scores, reverse=True)


def test_headphones_natural_query():
    results = search("I need black wireless headphones under 15000 with good battery life")["output"]["results"]
    assert results
    for p in results:
        assert p["category"]["slug"] == "headphones" and p["price"] <= 15000
    assert results[0]["specifications"]["color"] == "black"


def test_keyword_search_ranks_relevant_category_first():
    results = search("wireless headphones")["output"]["results"]
    assert all(p["category"]["slug"] == "headphones" for p in results[:10])


def test_all_results_exist_in_database():
    results = search("samsung phone")["output"]["results"]
    ids = [p["id"] for p in results]
    rows = db.fetch_all("SELECT id, name, price FROM products WHERE id = ANY(%s)", (ids,))
    assert len(rows) == len(ids)
    by_id = {r["id"]: r for r in rows}
    for p in results:
        assert by_id[p["id"]]["name"] == p["name"] and float(by_id[p["id"]]["price"]) == p["price"]


# ---------------------------------------------------------------- related terms
@pytest.mark.parametrize("query,category", [
    ("mobile", "smartphones"),
    ("cellphone", "smartphones"),
    ("earphones", "headphones"),
    ("notebook", "laptops"),
    ("tv", "televisions"),
])
def test_alternative_terms_find_the_right_category(query, category):
    out = search(query)["output"]
    assert out["total"] > 0
    assert out["results"][0]["category"]["slug"] == category
    assert out["expandedTerms"], "expansion should be reported"


def test_feature_synonym_expansion():
    out = search("bluetooth earbuds")["output"]
    expanded = {e["canonical"] for e in out["expandedTerms"]}
    assert "wireless" in expanded
    assert all("wireless" in p["features"] for p in out["results"][:5])


def test_typo_tolerance():
    out = search("samsng galxy")["output"]
    assert out["total"] > 0
    assert all(p["brand"] == "Samsung" for p in out["results"][:5])


# ---------------------------------------------------------------- filters
def test_category_and_price_filters():
    out = search("", filters={"category": "tablets", "min_price": 40000, "max_price": 60000})["output"]
    assert out["total"] > 0
    assert all(p["category"]["slug"] == "tablets" and 40000 <= p["price"] <= 60000 for p in out["results"])


def test_feature_filter_is_hard():
    out = search("headphones", filters={"features": ["noise cancelling"]})["output"]
    assert out["total"] > 0
    assert all("noise cancelling" in p["features"] for p in out["results"])


def test_brand_filter():
    out = search("laptop", filters={"brands": ["Apple"]})["output"]
    assert out["total"] == 2
    assert {p["brand"] for p in out["results"]} == {"Apple"}


def test_in_stock_filter():
    out = search("", filters={"category": "smartphones", "in_stock_only": True})["output"]
    assert out["total"] == 14  # Google Pixel 9 is out of stock
    assert all(p["isAvailable"] for p in out["results"])


def test_explicit_filter_and_query_budget_intersect():
    out = search("phone under 100000", filters={"min_price": 60000})["output"]
    assert all(60000 <= p["price"] <= 100000 for p in out["results"])


# ---------------------------------------------------------------- sorting & pagination
def test_sort_by_price():
    asc = [p["price"] for p in search("laptop", sort="price_asc")["output"]["results"]]
    desc = [p["price"] for p in search("laptop", sort="price_desc")["output"]["results"]]
    assert asc == sorted(asc) and desc == sorted(desc, reverse=True)


def test_pagination():
    page1 = search("", filters={"category": "laptops"}, limit=5, offset=0)["output"]
    page2 = search("", filters={"category": "laptops"}, limit=5, offset=5)["output"]
    assert page1["total"] == 15 and len(page1["results"]) == 5
    assert not {p["id"] for p in page1["results"]} & {p["id"] for p in page2["results"]}


# ---------------------------------------------------------------- relaxation loop
def test_relaxation_loop_runs_and_is_reported():
    result = search("apple laptop under 100000")
    out = result["output"]
    assert "query_relaxation" in result["agents_involved"]
    actions = [r["action"] for r in out["relaxations"]]
    assert actions == ["drop_brand", "widen_price"]
    assert out["total"] > 0 and "widened" in out["message"]
    # product_search ran once per round: initial + 2 relaxations
    assert sum(1 for a, e in events(result) if a == "product_search") == 3


def test_explicit_filters_are_never_relaxed():
    result = search("apple laptop", filters={"max_price": 100000})
    actions = [r["action"] for r in result["output"]["relaxations"]]
    assert "widen_price" not in actions
    assert all(p["price"] <= 100000 for p in result["output"]["results"])


def test_no_results_returns_suggestions():
    out = search("xyzzy flurb")["output"]
    assert out["total"] == 0 and out["results"] == []
    assert out["suggestions"]


# ---------------------------------------------------------------- failures
def test_empty_task_fails_with_recorded_error():
    result = search("")
    assert result["status"] == "FAILED"
    assert result["error"]["agent"] == "orchestrator"
    assert result["trace"][-1]["event_type"] == "AGENT_FAILED"
    assert result["output"] is None


def test_agent_exception_is_captured(monkeypatch):
    from app.agents import product_search

    def broken(plan):
        raise ConnectionError("database unavailable")

    monkeypatch.setattr(product_search, "retrieve", broken)
    result = search("laptop")
    assert result["status"] == "FAILED"
    assert result["error"] == {"agent": "product_search", "type": "ConnectionError", "message": "database unavailable"}
    assert events(result)[-1] == ("product_search", "AGENT_FAILED")


def test_unknown_task_type():
    with pytest.raises(UnknownTaskType):
        run_task("fraud_detection", {})


def test_registry_rejects_workflow_with_unknown_agent():
    from app.orchestration.registry import WorkflowDefinition

    with pytest.raises(ValueError):
        registry.register_workflow(WorkflowDefinition("x", "x", "x", builder=lambda r: None, agents=["nope"]))
