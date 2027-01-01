"""
Shared state of the product-search workflow.

LangGraph passes this dictionary from node to node. Each agent reads the
fields it needs and returns the fields it produces - this is how agents
share information:

  orchestrator         -> query_type, routing_reason
  query_understanding  -> requirements
  product_search       -> plan, expanded_terms, results, total
  orchestrator review  -> next
  query_relaxation     -> relaxations, relaxation_round
  result_aggregator    -> output
"""
from __future__ import annotations

from typing import TypedDict


class SearchState(TypedDict, total=False):
    task_id: int | None
    task_type: str
    input: dict

    query_type: str          # "keyword" | "natural"
    routing_reason: str
    requirements: dict | None

    plan: dict
    expanded_terms: list[dict]
    results: list[dict]
    total: int

    relaxation_round: int
    relaxations: list[dict]
    next: str                # "relax" | "done"

    output: dict


class RecommendationState(TypedDict, total=False):
    """
    Shared state of the recommendation workflow:
      orchestrator         -> next
      preference_analysis  -> profile
      recommendation       -> strategy, results, related
      result_aggregator    -> output
    """
    task_id: int | None
    task_type: str
    input: dict
    next: str                # "personal" | "similar"
    profile: dict
    strategy: str            # "personal" | "popular" | "similar"
    results: list[dict]
    related: list[dict]
    output: dict


class AssistantState(SearchState, total=False):
    """
    Shared state of the shopping assistant. It extends the search state, so
    the Product Search and Query Relaxation agents work in it unchanged:
      dialogue_understanding -> intent, dialogue (and the search fields)
      orchestrator           -> next
      product_knowledge      -> facts
      preference_analysis, recommendation -> profile, strategy, related
      shopping_assistant     -> output
    """
    intent: str
    dialogue: dict
    facts: dict
    profile: dict
    strategy: str
    related: list[dict]


class FraudState(TypedDict, total=False):
    """orchestrator -> (routing only), fraud_detection -> assessment, result_aggregator -> output"""
    task_id: int | None
    task_type: str
    input: dict
    assessment: dict
    output: dict


class ForecastState(TypedDict, total=False):
    """orchestrator -> (routing only), sales_forecasting -> forecast, result_aggregator -> output"""
    task_id: int | None
    task_type: str
    input: dict
    forecast: dict
    output: dict
