"""
Request validation for the AI service (Pydantic).
Express validates user input first; this is a second layer of defence.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SearchFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str | None = Field(default=None, max_length=80)
    min_price: float | None = Field(default=None, ge=0)
    max_price: float | None = Field(default=None, ge=0)
    brands: list[str] = Field(default_factory=list, max_length=10)
    features: list[str] = Field(default_factory=list, max_length=10)
    in_stock_only: bool = False

    @model_validator(mode="after")
    def price_order(self):
        if self.min_price is not None and self.max_price is not None and self.min_price > self.max_price:
            raise ValueError("min_price cannot be greater than max_price")
        return self


class ProductSearchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(default="", max_length=300)
    mode: Literal["auto", "keyword", "natural"] = "auto"
    filters: SearchFilters = Field(default_factory=SearchFilters)
    sort: Literal["relevance", "price_asc", "price_desc", "name", "newest"] = "relevance"
    limit: int = Field(default=24, ge=1, le=60)
    offset: int = Field(default=0, ge=0, le=10000)


class Interaction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: int = Field(ge=1)
    type: Literal["view", "purchase"]
    age_days: float = Field(ge=0, le=3650)


class SavedPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    categories: list[str] = Field(default_factory=list, max_length=20)
    brands: list[str] = Field(default_factory=list, max_length=20)
    max_price: float | None = Field(default=None, gt=0)


class CustomerSignals(BaseModel):
    """What Express knows about the customer. Empty for guests."""
    model_config = ConfigDict(extra="forbid")

    interactions: list[Interaction] = Field(default_factory=list, max_length=100)
    searches: list[str] = Field(default_factory=list, max_length=20)
    preferences: SavedPreferences = Field(default_factory=SavedPreferences)


class RecommendationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["personal", "similar"] = "personal"
    product_id: int | None = Field(default=None, ge=1)
    signals: CustomerSignals = Field(default_factory=CustomerSignals)
    limit: int = Field(default=8, ge=1, le=24)

    @model_validator(mode="after")
    def product_needed(self):
        if self.mode == "similar" and self.product_id is None:
            raise ValueError("product_id is required for similar products")
        return self


class AssistantContext(BaseModel):
    """Conversation memory. Produced by this service, stored by Express, sent back unchanged."""
    model_config = ConfigDict(extra="ignore")

    requirements: dict | None = None
    shown: list[int] = Field(default_factory=list, max_length=24)
    focus: int | None = None
    offset: int = Field(default=0, ge=0)
    asked: str | None = None
    open_budget: bool = False


class AssistantInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=500)
    context: AssistantContext = Field(default_factory=AssistantContext)
    product_id: int | None = Field(default=None, ge=1)
    signals: CustomerSignals = Field(default_factory=CustomerSignals)


class WorkflowRunRequest(BaseModel):
    task_id: int | None = None
    task_type: str = Field(pattern=r"^[a-z][a-z0-9_]*$", max_length=60)
    input: dict = Field(default_factory=dict)


# Validators for each task type's input. Future task types add an entry.
TASK_INPUT_SCHEMAS: dict[str, type[BaseModel]] = {
    "product_search": ProductSearchInput,
    "recommendations": RecommendationInput,
    "shopping_assistant": AssistantInput,
}
