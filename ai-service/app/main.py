"""
AI service HTTP API (FastAPI).

Called ONLY by the Express backend, never by the browser:
  GET  /health          - service, database and search-index status (no key needed)
  GET  /agents          - registered agents and workflows (incl. LangGraph diagram)
  POST /workflows/run   - run a task through its LangGraph workflow

Protected endpoints require the header  X-Internal-Key: <AI_SERVICE_KEY>.
The service listens on 127.0.0.1 by default, so it is not reachable from
other machines.
"""
from __future__ import annotations

import hmac
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError

from app import db
from app.config import settings
from app.orchestration.runner import registry, run_task
from app.schemas import TASK_INPUT_SCHEMAS, WorkflowRunRequest
from app.search.ranker import tfidf_index
from app.search.vocabulary import load_vocabulary

logger = logging.getLogger("mice.ai")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Warm up: load vocabulary and build the TF-IDF index once at startup.
    try:
        await run_in_threadpool(load_vocabulary, True)
        await run_in_threadpool(tfidf_index.ensure_fresh)
        logger.info("Search vocabulary and TF-IDF index ready (%s terms).", tfidf_index.vocabulary_size)
    except Exception as error:  # noqa: BLE001 - service still starts; /health reports the problem
        logger.warning("Warm-up failed (database not reachable?): %s", error)
    yield
    db.close_pool()


app = FastAPI(
    title="MICE AI Service",
    description="LangGraph agent coordination and intelligent product search for the "
    "Multi-Agent Intelligent Commerce Platform.",
    version="1.0.0",
    lifespan=lifespan,
)


def require_internal_key(x_internal_key: str | None = Header(default=None)) -> None:
    expected = settings.internal_api_key
    if not expected:
        return  # only possible when AI_ENV=test
    if not x_internal_key or not hmac.compare_digest(x_internal_key, expected):
        raise HTTPException(status_code=401, detail="Missing or invalid X-Internal-Key header.")


@app.get("/health")
def health():
    database = "up"
    try:
        db.fetch_one("SELECT 1 AS ok")
    except Exception:  # noqa: BLE001
        database = "down"
    return {
        "service": "mice-ai-service",
        "status": "ok" if database == "up" else "degraded",
        "database": database,
        "agents": len(registry.agents()),
        "workflows": [w.task_type for w in registry.workflows()],
        "tfidf_vocabulary_size": tfidf_index.vocabulary_size,
    }


@app.get("/agents", dependencies=[Depends(require_internal_key)])
def list_agents():
    agents = [agent.info() for agent in registry.agents()]
    workflows = []
    for wf in registry.workflows():
        try:
            diagram = registry.compiled(wf.task_type).get_graph().draw_mermaid()
        except Exception:  # noqa: BLE001 - diagram is optional
            diagram = None
        workflows.append({
            "task_type": wf.task_type,
            "name": wf.name,
            "description": wf.description,
            "agents": wf.agents,
            "primary_agent": wf.primary_agent,
            "mermaid": diagram,
        })
    return {"agents": agents, "workflows": workflows}


@app.post("/workflows/run", dependencies=[Depends(require_internal_key)])
def run_workflow(request: WorkflowRunRequest):
    workflow = registry.workflow(request.task_type)
    if workflow is None:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown task type '{request.task_type}'. "
            f"Available: {[w.task_type for w in registry.workflows()]}",
        )

    schema = TASK_INPUT_SCHEMAS.get(request.task_type)
    task_input = request.input
    if schema is not None:
        try:
            task_input = schema.model_validate(request.input).model_dump()
        except ValidationError as error:
            raise HTTPException(
                status_code=422,
                detail=[{"field": ".".join(str(p) for p in e["loc"]), "message": e["msg"]} for e in error.errors()],
            ) from error

    # Workflow outcome (COMPLETED or FAILED) is returned with HTTP 200;
    # Express records it in the task tables.
    return run_task(request.task_type, task_input, request.task_id)
