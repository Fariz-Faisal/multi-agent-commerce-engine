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

from app.orchestration.state import SearchState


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
