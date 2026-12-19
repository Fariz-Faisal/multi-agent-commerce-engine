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


class WorkflowRunRequest(BaseModel):
    task_id: int | None = None
    task_type: str = Field(pattern=r"^[a-z][a-z0-9_]*$", max_length=60)
    input: dict = Field(default_factory=dict)


# Validators for each task type's input. Future task types add an entry.
TASK_INPUT_SCHEMAS: dict[str, type[BaseModel]] = {
    "product_search": ProductSearchInput,
}
