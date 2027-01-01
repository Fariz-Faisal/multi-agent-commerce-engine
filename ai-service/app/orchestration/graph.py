"""
LangGraph workflow definitions.

Product search workflow (task type "product_search"):

    START
      |
  [orchestrator] --keyword--------------------+
      | natural                               |
      v                                       v
  [query_understanding] -----------> [product_search] <-------------+
                                              |                     |
                                              v                     |
                                     [evaluate_results]             |
                                   (orchestrator review)            |
                                     | done          | relax        |
                                     v               v              |
                             [result_aggregator]  [query_relaxation]+
                                     |
                                    END

LangGraph provides: the shared state (SearchState), the conditional edges
(routing decisions) and the loop back from relaxation to search.
"""
from __future__ import annotations

from langgraph.graph import END, START, StateGraph

from app.agents.recommendation_flow import RecommendationAggregator, RecommendationRouter
from app.agents.shopping_assistant import AssistantResultEvaluator, AssistantRouter
from app.agents.fraud_detection import FraudAggregator, FraudRouter
from app.agents.sales_forecasting import ForecastAggregator, ForecastRouter
from app.orchestration.state import AssistantState, ForecastState, FraudState, RecommendationState, SearchState


def build_product_search_graph(registry):
    graph = StateGraph(SearchState)

    graph.add_node("orchestrator", registry.agent("orchestrator"))
    graph.add_node("query_understanding", registry.agent("query_understanding"))
    graph.add_node("product_search", registry.agent("product_search"))
    graph.add_node("evaluate_results", registry.result_evaluator)
    graph.add_node("query_relaxation", registry.agent("query_relaxation"))
    graph.add_node("result_aggregator", registry.agent("result_aggregator"))

    graph.add_edge(START, "orchestrator")
    graph.add_conditional_edges(
        "orchestrator",
        lambda state: state["query_type"],
        {"natural": "query_understanding", "keyword": "product_search"},
    )
    graph.add_edge("query_understanding", "product_search")
    graph.add_edge("product_search", "evaluate_results")
    graph.add_conditional_edges(
        "evaluate_results",
        lambda state: state["next"],
        {"relax": "query_relaxation", "done": "result_aggregator"},
    )
    graph.add_edge("query_relaxation", "product_search")
    graph.add_edge("result_aggregator", END)

    return graph.compile()


def build_recommendation_graph(registry):
    """
    START -> [orchestrator] --personal--> [preference_analysis] --> [recommendation] -> [result_aggregator] -> END
                    |                                                     ^
                    +--similar (a product is given)-----------------------+
    """
    graph = StateGraph(RecommendationState)
    graph.add_node("orchestrator", RecommendationRouter())
    graph.add_node("preference_analysis", registry.agent("preference_analysis"))
    graph.add_node("recommendation", registry.agent("recommendation"))
    graph.add_node("result_aggregator", RecommendationAggregator())

    graph.add_edge(START, "orchestrator")
    graph.add_conditional_edges(
        "orchestrator",
        lambda state: state["next"],
        {"personal": "preference_analysis", "similar": "recommendation"},
    )
    graph.add_edge("preference_analysis", "recommendation")
    graph.add_edge("recommendation", "result_aggregator")
    graph.add_edge("result_aggregator", END)
    return graph.compile()


def build_assistant_graph(registry):
    """
    START -> [dialogue_understanding] -> [orchestrator] routes by intent:
      find               -> [product_search] <-> [evaluate_results / query_relaxation]
      similar            -> [recommendation]
      recommend          -> [preference_analysis] -> [recommendation]
      question, compare, explain -> [product_knowledge]
      anything else      -> (no further agent needed)
    every route ends in [shopping_assistant] -> END
    """
    graph = StateGraph(AssistantState)
    for key in ("dialogue_understanding", "product_search", "query_relaxation", "preference_analysis",
                "recommendation", "product_knowledge", "shopping_assistant"):
        graph.add_node(key, registry.agent(key))
    graph.add_node("orchestrator", AssistantRouter())
    graph.add_node("evaluate_results", AssistantResultEvaluator())

    graph.add_edge(START, "dialogue_understanding")
    graph.add_edge("dialogue_understanding", "orchestrator")
    targets = ("product_search", "recommendation", "preference_analysis", "product_knowledge", "shopping_assistant")
    graph.add_conditional_edges("orchestrator", lambda state: state["next"], {t: t for t in targets})
    graph.add_edge("product_search", "evaluate_results")
    graph.add_conditional_edges(
        "evaluate_results",
        lambda state: state["next"],
        {"relax": "query_relaxation", "done": "shopping_assistant"},
    )
    graph.add_edge("query_relaxation", "product_search")
    graph.add_edge("preference_analysis", "recommendation")
    graph.add_edge("recommendation", "shopping_assistant")
    graph.add_edge("product_knowledge", "shopping_assistant")
    graph.add_edge("shopping_assistant", END)
    return graph.compile()


def _linear_graph(state_type, router, agent, aggregator, agent_key):
    graph = StateGraph(state_type)
    graph.add_node("orchestrator", router)
    graph.add_node(agent_key, agent)
    graph.add_node("result_aggregator", aggregator)
    graph.add_edge(START, "orchestrator")
    graph.add_edge("orchestrator", agent_key)
    graph.add_edge(agent_key, "result_aggregator")
    graph.add_edge("result_aggregator", END)
    return graph.compile()


def build_fraud_graph(registry):
    """START -> [orchestrator] -> [fraud_detection] -> [result_aggregator] (score -> decision) -> END"""
    return _linear_graph(FraudState, FraudRouter(), registry.agent("fraud_detection"), FraudAggregator(), "fraud_detection")


def build_forecast_graph(registry):
    """START -> [orchestrator] -> [sales_forecasting] -> [result_aggregator] (figures, insights) -> END"""
    return _linear_graph(ForecastState, ForecastRouter(), registry.agent("sales_forecasting"), ForecastAggregator(), "sales_forecasting")
