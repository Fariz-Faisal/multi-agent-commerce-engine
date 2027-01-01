"""
FastAPI endpoint tests.
"""


def run(client, headers, **body):
    return client.post("/workflows/run", json=body, headers=headers)


def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "up"
    assert {"product_search", "recommendations", "shopping_assistant", "fraud_check", "sales_forecast"} == set(body["workflows"])
    assert body["tfidf_vocabulary_size"] > 0


def test_internal_key_required(client):
    assert client.get("/agents").status_code == 401
    assert client.get("/agents", headers={"X-Internal-Key": "wrong"}).status_code == 401
    assert client.post("/workflows/run", json={"task_type": "product_search", "input": {"query": "x"}}).status_code == 401


def test_agents_endpoint_lists_agents_and_graph(client, auth_headers):
    body = client.get("/agents", headers=auth_headers).json()
    keys = {a["key"] for a in body["agents"]}
    assert {"orchestrator", "query_understanding", "product_search", "query_relaxation", "result_aggregator",
            "preference_analysis", "recommendation", "dialogue_understanding", "product_knowledge",
            "shopping_assistant", "fraud_detection", "sales_forecasting"} == keys
    assert all(a["technique"] for a in body["agents"])
    workflow = body["workflows"][0]
    assert workflow["task_type"] == "product_search"
    assert "query_relaxation" in workflow["mermaid"]


def test_run_workflow_success(client, auth_headers):
    res = run(client, auth_headers, task_id=7, task_type="product_search",
              input={"query": "gaming laptop under 200000", "limit": 3})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "COMPLETED"
    assert len(body["output"]["results"]) == 3
    assert body["trace"]


def test_defaults_are_applied(client, auth_headers):
    body = run(client, auth_headers, task_type="product_search", input={"query": "phone"}).json()
    assert body["output"]["limit"] == 24 and body["output"]["offset"] == 0


def test_invalid_input_is_rejected(client, auth_headers):
    cases = [
        {"query": "phone", "limit": 1000},
        {"query": "phone", "sort": "random"},
        {"query": "phone", "mode": "magic"},
        {"query": "x" * 301},
        {"query": "phone", "filters": {"min_price": 5000, "max_price": 100}},
        {"query": "phone", "filters": {"min_price": -1}},
        {"query": "phone", "unexpected": True},
    ]
    for task_input in cases:
        res = run(client, auth_headers, task_type="product_search", input=task_input)
        assert res.status_code == 422, task_input


def test_unknown_task_type_is_404(client, auth_headers):
    res = run(client, auth_headers, task_type="sales_forecasting", input={})
    assert res.status_code == 404


def test_invalid_task_type_format_is_422(client, auth_headers):
    assert run(client, auth_headers, task_type="DROP TABLE", input={}).status_code == 422


def test_failed_workflow_returns_200_with_failed_status(client, auth_headers):
    body = run(client, auth_headers, task_type="product_search", input={"query": ""}).json()
    assert body["status"] == "FAILED"
    assert body["error"]["agent"] == "orchestrator"
