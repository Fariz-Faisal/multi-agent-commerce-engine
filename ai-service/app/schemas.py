"""
Request validation for the AI service (Pydantic).
Express validates user input first; this is a second layer of defence.
"""
from __future__ import annotations

import re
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


class FraudOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total: float = Field(gt=0)
    item_count: int = Field(ge=1, le=100)
    max_quantity: int = Field(ge=1, le=100)
    max_quantity_unit_price: float = Field(ge=0)
    payment_method: Literal["card", "cod"]
    hour: int = Field(ge=0, le=23)
    time: str | None = Field(default=None, max_length=5)
    city: str = Field(min_length=1, max_length=60)


class FraudCustomer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_age_hours: float = Field(ge=0)
    previous_orders: int = Field(ge=0)
    previous_average: float | None = Field(default=None, ge=0)
    previous_cities: list[str] = Field(default_factory=list, max_length=20)
    night_orders_before: int = Field(default=0, ge=0)
    failed_payments_last_hour: int = Field(default=0, ge=0)
    failed_payments_minutes: float | None = Field(default=None, ge=0)


class FraudAddress(BaseModel):
    model_config = ConfigDict(extra="forbid")

    other_accounts: int = Field(default=0, ge=0)


class FraudPlatform(BaseModel):
    """Statistics of recent order values on the platform (log scale)."""
    model_config = ConfigDict(extra="forbid")

    order_count: int = Field(default=0, ge=0)
    log_mean: float | None = None
    log_std: float | None = Field(default=None, ge=0)


class FraudThresholds(BaseModel):
    model_config = ConfigDict(extra="forbid")

    review: int = Field(default=40, ge=1, le=99)
    alert: int = Field(default=70, ge=2, le=100)

    @model_validator(mode="after")
    def ordered(self):
        if self.review >= self.alert:
            raise ValueError("review must be lower than alert")
        return self


class FraudCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order: FraudOrder
    customer: FraudCustomer
    address: FraudAddress = Field(default_factory=FraudAddress)
    platform: FraudPlatform = Field(default_factory=FraudPlatform)
    thresholds: FraudThresholds = Field(default_factory=FraudThresholds)
    order_number: str | None = Field(default=None, max_length=20)


class ProductSales(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: int = Field(ge=1)
    name: str = Field(min_length=1, max_length=200)
    units: list[float] = Field(min_length=1, max_length=60)


class SalesForecastInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    months: list[str] = Field(min_length=12, max_length=60)
    products: list[ProductSales] = Field(min_length=1, max_length=500)
    horizon: int = Field(default=3, ge=1, le=6)
    product_id: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def consistent(self):
        if any(not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", m) for m in self.months):
            raise ValueError("months must look like 2026-11")
        if any(len(p.units) != len(self.months) for p in self.products):
            raise ValueError("every product needs one value per month")
        if any(u < 0 for p in self.products for u in p.units):
            raise ValueError("units cannot be negative")
        if self.product_id is not None and all(p.id != self.product_id for p in self.products):
            raise ValueError("product_id is not in products")
        return self


class WorkflowRunRequest(BaseModel):
    task_id: int | None = None
    task_type: str = Field(pattern=r"^[a-z][a-z0-9_]*$", max_length=60)
    input: dict = Field(default_factory=dict)


# Validators for each task type's input. Future task types add an entry.
TASK_INPUT_SCHEMAS: dict[str, type[BaseModel]] = {
    "product_search": ProductSearchInput,
    "recommendations": RecommendationInput,
    "shopping_assistant": AssistantInput,
    "fraud_check": FraudCheckInput,
    "sales_forecast": SalesForecastInput,
}
