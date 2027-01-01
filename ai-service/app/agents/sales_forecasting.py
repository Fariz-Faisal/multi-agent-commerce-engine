"""
Sales Forecasting (Module 9).

Forecast workflow (task type "sales_forecast"):

    START -> [orchestrator] -> [sales_forecasting] -> [result_aggregator] -> END

Express sends the units sold per product and month (from order_items); the
Sales Forecasting Agent returns the expected units for the next 1 to 6 months.

Method (classical multiplicative decomposition, explained step by step):
  1. Seasonal index. The monthly totals of ALL products are compared with
     their straight-line trend; the ratio for each calendar month, averaged
     and scaled so the average month is 1.00, is the seasonal index
     (November 1.30 means 30% more sales than an average month).
     All products are pooled because one product alone has too little data.
  2. Trend per product. Each product's sales are divided by the seasonal
     index (deseasonalised) and a straight line is fitted with least squares.
  3. Forecast = trend line extended into the future x seasonal index of
     that calendar month.
  4. Likely range. 80% band = forecast x (1 +/- 1.28 x relative error x
     sqrt(months ahead)), so the band widens further into the future.
  5. Accuracy (backtest). For each of the last 12 months the model is
     fitted ONLY on the months before it and asked to predict it; accuracy
     = 100% - mean absolute percentage error of those predictions. This is
     an honest test, because the model never saw the month it predicted.
"""
from __future__ import annotations

import math

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder

MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
BACKTEST_MONTHS = 12
MIN_HISTORY = 12
Z80 = 1.28


def calendar_month(label: str) -> int:
    """'2026-11' -> 10 (0 = January)."""
    return int(label[5:7]) - 1


def add_months(label: str, n: int) -> str:
    year, month = int(label[:4]), int(label[5:7]) - 1 + n
    return f"{year + month // 12}-{month % 12 + 1:02d}"


def line_fit(values: list[float]) -> tuple[float, float]:
    """Least-squares straight line: value ~ a + b * t."""
    n = len(values)
    if n == 1:
        return values[0], 0.0
    mean_t, mean_v = (n - 1) / 2, sum(values) / n
    var = sum((t - mean_t) ** 2 for t in range(n))
    b = sum((t - mean_t) * (v - mean_v) for t, v in enumerate(values)) / var
    return mean_v - b * mean_t, b


def seasonal_index(totals: list[float], months: list[str]) -> list[float]:
    a, b = line_fit(totals)
    ratios: dict[int, list[float]] = {}
    for t, value in enumerate(totals):
        trend = a + b * t
        if trend > 0:
            ratios.setdefault(calendar_month(months[t]), []).append(value / trend)
    index = [sum(ratios[m]) / len(ratios[m]) if m in ratios else 1.0 for m in range(12)]
    mean = sum(index) / 12
    return [v / mean for v in index] if mean > 0 else [1.0] * 12


class ProductModel:
    """Trend line of one product on deseasonalised sales."""

    def __init__(self, units: list[float], months: list[str], season: list[float]):
        self.months, self.season = months, season
        deseasonalised = [u / season[calendar_month(m)] for u, m in zip(units, months)]
        self.a, self.b = line_fit(deseasonalised)
        self.level = sum(deseasonalised) / len(deseasonalised)

    def predict(self, t: int) -> float:
        label = add_months(self.months[0], t)
        return max(0.0, self.a + self.b * t) * self.season[calendar_month(label)]

    @property
    def trend_per_year(self) -> float:
        return 12 * self.b / self.level if self.level > 0 else 0.0


def relative_error(actual: list[float], predicted: list[float]) -> float:
    pairs = [(a, p) for a, p in zip(actual, predicted) if a > 0]
    if not pairs:
        return 0.0
    return math.sqrt(sum(((a - p) / a) ** 2 for a, p in pairs) / len(pairs))


def accuracy(actual: list[float], predicted: list[float]) -> float | None:
    pairs = [(a, p) for a, p in zip(actual, predicted) if a > 0 and p is not None]
    if not pairs:
        return None
    mape = sum(abs(a - p) / a for a, p in pairs) / len(pairs)
    return round(max(0.0, 100 * (1 - mape)), 1)


def backtest(products: list[dict], months: list[str]) -> dict[int, list[float | None]]:
    """One-step-ahead predictions for the last months, each made without seeing that month."""
    n = len(months)
    result = {p["id"]: [None] * n for p in products}
    for k in range(max(MIN_HISTORY, n - BACKTEST_MONTHS), n):
        past = months[:k]
        totals = [sum(p["units"][t] for p in products) for t in range(k)]
        season = seasonal_index(totals, past)
        for p in products:
            result[p["id"]][k] = ProductModel(p["units"][:k], past, season).predict(k)
    return result


def forecast(task_input: dict) -> dict:
    months, products, horizon = task_input["months"], task_input["products"], task_input["horizon"]
    n = len(months)
    totals = [sum(p["units"][t] for p in products) for t in range(n)]
    season = seasonal_index(totals, months)
    tests = backtest(products, months)
    future = [add_months(months[-1], h + 1) for h in range(horizon)]

    rows = []
    for p in products:
        model = ProductModel(p["units"], months, season)
        fitted = [model.predict(t) for t in range(n)]
        error = relative_error(p["units"], fitted)
        values = [model.predict(n + h) for h in range(horizon)]
        rows.append({
            "id": p["id"],
            "name": p["name"],
            "actual": p["units"],
            "backtest": tests[p["id"]],
            "forecast": values,
            "error": error,
            "trendPerYear": round(model.trend_per_year, 3),
            "accuracy": accuracy(p["units"], tests[p["id"]]),
        })
    return {"months": months, "future": future, "season": season, "rows": rows}


def combine(rows: list[dict], n: int, horizon: int) -> dict:
    """Sum the chosen products into one series with its likely range."""
    actual = [sum(r["actual"][t] for r in rows) for t in range(n)]
    tested = [None if rows[0]["backtest"][t] is None else sum(r["backtest"][t] for r in rows) for t in range(n)]
    values = [sum(r["forecast"][h] for r in rows) for h in range(horizon)]
    # Error of the combined series, measured on the backtest where it exists.
    known = [(a, p) for a, p in zip(actual, tested) if p is not None]
    error = relative_error([a for a, _ in known], [p for _, p in known]) if known else max(r["error"] for r in rows)
    low = [max(0.0, v * (1 - Z80 * error * math.sqrt(h + 1))) for h, v in enumerate(values)]
    high = [v * (1 + Z80 * error * math.sqrt(h + 1)) for h, v in enumerate(values)]
    return {"actual": actual, "backtest": tested, "forecast": values, "low": low, "high": high,
            "accuracy": accuracy(actual, tested)}


def month_name(label: str) -> str:
    return f"{MONTH_NAMES[calendar_month(label)]} {label[:4]}"


def rounded(values):
    return [None if v is None else round(v, 1) for v in values]


class SalesForecastingAgent(BaseAgent):
    key = "sales_forecasting"
    name = "Sales Forecasting Agent"
    module = "Sales Forecasting"
    technique = "Seasonal index x least-squares trend (classical decomposition), backtested one month ahead"
    description = "Forecasts monthly demand per product and measures its own accuracy."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        return {"forecast": forecast(state["input"])}

    def input_summary(self, state: dict) -> dict:
        i = state["input"]
        return {"products": len(i["products"]), "months_of_history": len(i["months"]), "horizon": i["horizon"]}

    def output_summary(self, update: dict) -> dict:
        f = update["forecast"]
        season = f["season"]
        return {"peak_month": MONTH_NAMES[season.index(max(season))], "products": len(f["rows"])}

    def message(self, update: dict) -> str:
        f = update["forecast"]
        season = f["season"]
        peak = season.index(max(season))
        return (f"Fitted {len(f['rows'])} product(s) on {len(f['months'])} months; "
                f"seasonal peak in {MONTH_NAMES[peak]} (index {season[peak]:.2f}); backtested on the last {BACKTEST_MONTHS} months.")


class ForecastRouter(BaseAgent):
    key = "orchestrator"
    name = "Orchestrator"
    module = "AI Agent Coordination"
    technique = "Rule-based routing in a LangGraph state machine"
    description = "Routes forecasting tasks."
    record_completion = False

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        return {}

    def after_success(self, update, recorder, started_at, started_perf):
        recorder.record_instant(
            agent_key=self.key, event_type="ROUTED",
            message="Demand forecast requested -> routed to sales_forecasting.",
            output={"next_agent": "sales_forecasting"},
        )


class ForecastAggregator(BaseAgent):
    key = "result_aggregator"
    name = "Result Aggregator"
    module = "AI Agent Coordination"
    technique = "Deterministic aggregation of agent outputs"
    description = "Combines the product forecasts into figures, a chart series and insights."
    record_completion = False

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        task_input, f = state["input"], state["forecast"]
        horizon, months, future = task_input["horizon"], f["months"], f["future"]
        n = len(months)
        focus = task_input.get("product_id")
        chosen = [r for r in f["rows"] if r["id"] == focus] if focus else f["rows"]
        if not chosen:
            raise ValueError(f"Product {focus} has no sales history.")
        series = combine(chosen, n, horizon)

        expected = sum(series["forecast"])
        previous = sum(series["actual"][-horizon:])
        peak = max(range(horizon), key=lambda h: series["forecast"][h])
        season = f["season"]

        insights = []
        top = season.index(max(season))
        low = season.index(min(season))
        insights.append(f"Demand is highest in {MONTH_NAMES[top]} ({round(season[top] * 100)} against an average month of 100) "
                        f"and lowest in {MONTH_NAMES[low]} ({round(season[low] * 100)}).")
        if len(f["rows"]) > 1 and not focus:
            growing = max(f["rows"], key=lambda r: r["trendPerYear"])
            falling = min(f["rows"], key=lambda r: r["trendPerYear"])
            if growing["trendPerYear"] > 0:
                insights.append(f"{growing['name']} is growing fastest: about {growing['trendPerYear'] * 100:+.0f}% a year.")
            if falling["trendPerYear"] < 0:
                insights.append(f"{falling['name']} is falling: about {falling['trendPerYear'] * 100:+.0f}% a year. Consider a lower price or a promotion.")
        elif focus:
            t = chosen[0]["trendPerYear"]
            insights.append(f"The yearly trend of this product is {t * 100:+.0f}%.")
        if previous:
            change = (expected - previous) / previous
            insights.append(f"Expected sales for the next {horizon} month(s) are {abs(change) * 100:.0f}% "
                            f"{'higher' if change >= 0 else 'lower'} than the {horizon} month(s) before.")

        products = sorted(({
            "id": r["id"], "name": r["name"],
            "lastMonth": r["actual"][-1],
            "forecast": rounded(r["forecast"]),
            "trendPerYear": r["trendPerYear"],
            "accuracy": r["accuracy"],
        } for r in chosen), key=lambda r: -sum(r["forecast"]))

        return {"output": {
            "months": months,
            "forecastMonths": future,
            "seasonalIndex": [round(v, 3) for v in season],
            "productId": focus,
            "series": {k: rounded(v) if isinstance(v, list) else v for k, v in series.items()},
            "summary": {
                "expected": round(expected),
                "previous": previous,
                "change": round((expected - previous) / previous, 4) if previous else None,
                "peakMonth": future[peak],
                "peakLabel": month_name(future[peak]),
                "peakUnits": round(series["forecast"][peak]),
                "accuracy": series["accuracy"],
                "backtestMonths": sum(1 for v in series["backtest"] if v is not None),
            },
            "insights": insights,
            "products": products,
            "method": "Seasonal index x straight-line trend, fitted on past orders.",
            "message": f"Forecast for {len(chosen)} product(s), next {horizon} month(s): about {round(expected)} units.",
            "total": len(chosen),
        }}

    def after_success(self, update, recorder, started_at, started_perf):
        out = update["output"]
        recorder.record(
            agent_key=self.key, event_type="RESULT_COMBINED", status="COMPLETED",
            message=f"Combined {out['total']} product forecast(s): {out['summary']['expected']} units expected, "
                    f"backtest accuracy {out['summary']['accuracy']}%.",
            started_at=started_at, started_perf=started_perf,
            output={"expected": out["summary"]["expected"], "accuracy": out["summary"]["accuracy"]},
        )
