"""
Runs a task through its LangGraph workflow and returns the unified result
plus the full execution trace.

This module also creates the default registry:
  agents:    orchestrator, query_understanding, product_search,
             query_relaxation, result_aggregator
             preference_analysis, recommendation,
             dialogue_understanding, product_knowledge, shopping_assistant,
             fraud_detection, sales_forecasting
  workflows: product_search, recommendations, shopping_assistant,
             fraud_check, sales_forecast
"""
from __future__ import annotations

import time

from app.agents.base import AgentExecutionError
from app.agents.dialogue_understanding import DialogueUnderstandingAgent
from app.agents.fraud_detection import FraudDetectionAgent
from app.agents.orchestrator import OrchestratorAgent, ResultEvaluator
from app.agents.product_knowledge import ProductKnowledgeAgent
from app.agents.product_search import ProductSearchAgent
from app.agents.preference_analysis import PreferenceAnalysisAgent
from app.agents.query_relaxation import QueryRelaxationAgent
from app.agents.query_understanding import QueryUnderstandingAgent
from app.agents.recommendation import RecommendationAgent
from app.agents.result_aggregator import ResultAggregatorAgent
from app.agents.sales_forecasting import SalesForecastingAgent
from app.agents.shopping_assistant import ShoppingAssistantAgent
from app.orchestration.graph import (
    build_assistant_graph,
    build_forecast_graph,
    build_fraud_graph,
    build_product_search_graph,
    build_recommendation_graph,
)
from app.orchestration.registry import AgentRegistry, WorkflowDefinition
from app.orchestration.trace import TraceRecorder

# LangGraph's default recursion limit is 25 steps; our longest path is far below it.
RECURSION_LIMIT = 25


class UnknownTaskType(Exception):
    pass


def build_default_registry() -> AgentRegistry:
    registry = AgentRegistry()
    for agent in (
        OrchestratorAgent(),
        QueryUnderstandingAgent(),
        ProductSearchAgent(),
        QueryRelaxationAgent(),
        ResultAggregatorAgent(),
        PreferenceAnalysisAgent(),
        RecommendationAgent(),
        DialogueUnderstandingAgent(),
        ProductKnowledgeAgent(),
        ShoppingAssistantAgent(),
        FraudDetectionAgent(),
        SalesForecastingAgent(),
    ):
        registry.register_agent(agent)
    registry.result_evaluator = ResultEvaluator()

    registry.register_workflow(
        WorkflowDefinition(
            task_type="product_search",
            name="Intelligent Product Search",
            description="Classify the query, understand requirements, search, relax if needed, combine results.",
            builder=build_product_search_graph,
            agents=["orchestrator", "query_understanding", "product_search", "query_relaxation", "result_aggregator"],
            primary_agent="product_search",
        )
    )
    registry.register_workflow(
        WorkflowDefinition(
            task_type="recommendations",
            name="Smart Recommendations",
            description="Build a preference profile, then rank products for the customer, or find products similar to a given one.",
            builder=build_recommendation_graph,
            agents=["orchestrator", "preference_analysis", "recommendation", "result_aggregator"],
            primary_agent="recommendation",
        )
    )
    registry.register_workflow(
        WorkflowDefinition(
            task_type="shopping_assistant",
            name="AI Shopping Assistant",
            description="Understand a chat message, let the right agents find, compare or explain products, and write the reply.",
            builder=build_assistant_graph,
            agents=["dialogue_understanding", "orchestrator", "product_search", "query_relaxation", "preference_analysis",
                    "recommendation", "product_knowledge", "shopping_assistant"],
            primary_agent="shopping_assistant",
        )
    )
    registry.register_workflow(
        WorkflowDefinition(
            task_type="fraud_check",
            name="Fraud Detection",
            description="Score a new order from 0 to 100 with explained checks, then decide: accept, hold for review, or alert.",
            builder=build_fraud_graph,
            agents=["orchestrator", "fraud_detection", "result_aggregator"],
            primary_agent="fraud_detection",
        )
    )
    registry.register_workflow(
        WorkflowDefinition(
            task_type="sales_forecast",
            name="Sales Forecasting",
            description="Forecast monthly demand per product from past orders and report the backtest accuracy.",
            builder=build_forecast_graph,
            agents=["orchestrator", "sales_forecasting", "result_aggregator"],
            primary_agent="sales_forecasting",
        )
    )
    # Future modules register further workflows here.
    return registry


registry = build_default_registry()


def run_task(task_type: str, task_input: dict, task_id: int | None = None) -> dict:
    workflow = registry.workflow(task_type)
    if workflow is None:
        raise UnknownTaskType(
            f"Unknown task type '{task_type}'. Available: {[w.task_type for w in registry.workflows()]}"
        )

    recorder = TraceRecorder()
    started = time.perf_counter()
    initial_state = {"task_id": task_id, "task_type": task_type, "input": task_input}

    try:
        final_state = registry.compiled(task_type).invoke(
            initial_state,
            config={"configurable": {"recorder": recorder}, "recursion_limit": RECURSION_LIMIT},
        )
        return {
            "status": "COMPLETED",
            "task_type": task_type,
            "primary_agent": workflow.primary_agent,
            "agents_involved": recorder.agents_involved,
            "output": final_state["output"],
            "trace": recorder.steps,
            "duration_ms": round((time.perf_counter() - started) * 1000, 2),
            "error": None,
        }
    except AgentExecutionError as error:
        return _failed(workflow, recorder, started, error.agent_key, error.original)
    except Exception as error:  # noqa: BLE001 - graph-level failure
        return _failed(workflow, recorder, started, None, error)


def _failed(workflow, recorder, started, agent_key, error) -> dict:
    return {
        "status": "FAILED",
        "task_type": workflow.task_type,
        "primary_agent": workflow.primary_agent,
        "agents_involved": recorder.agents_involved,
        "output": None,
        "trace": recorder.steps,
        "duration_ms": round((time.perf_counter() - started) * 1000, 2),
        "error": {"agent": agent_key, "type": type(error).__name__, "message": str(error)},
    }
