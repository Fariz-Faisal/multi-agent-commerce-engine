"""
Fraud Detection (Module 8) and Sales Forecasting (Module 9).
Pure calculations: no database is needed.
"""
import math

import pytest

from app.agents.fraud_detection import assess
from app.agents.sales_forecasting import add_months, forecast, line_fit, seasonal_index
from app.orchestration.runner import run_task

PLATFORM = {"order_count": 500, "log_mean": math.log(30000), "log_std": 0.8}


def order_input(**changes):
    data = {
        "order": {"total": 25000, "item_count": 1, "max_quantity": 1, "max_quantity_unit_price": 24750,
                  "payment_method": "card", "hour": 14, "time": "14:10", "city": "Lahore"},
        "customer": {"account_age_hours": 24 * 200, "previous_orders": 4, "previous_average": 20000,
                     "previous_cities": ["Lahore"], "night_orders_before": 0, "failed_payments_last_hour": 0},
        "address": {"other_accounts": 0},
        "platform": PLATFORM,
        "thresholds": {"review": 40, "alert": 70},
    }
    for path, value in changes.items():
        section, key = path.split("__")
        data[section][key] = value
    return data


def points(result, key):
    return next(c["points"] for c in result["checks"] if c["key"] == key)


# ------------------------------------------------------------------ fraud checks
def test_normal_order_scores_zero():
    result = assess(order_input())
    assert result["score"] == 0
    assert len(result["checks"]) == 7


def test_order_value_uses_standard_deviations():
    far = assess(order_input(order__total=30000 * math.exp(0.8 * 2.6)))
    above = assess(order_input(order__total=30000 * math.exp(0.8 * 1.6), customer__previous_average=60000))
    assert points(far, "order_value") == 25
    assert "standard deviations" in far["checks"][0]["detail"]
    assert points(above, "order_value") == 15


def test_order_value_without_statistics_uses_fixed_limits():
    few = {"order_count": 3, "log_mean": None, "log_std": None}
    assert points(assess(order_input(order__total=260000, platform__order_count=3) | {"platform": few}), "order_value") == 20


def test_large_jump_against_own_average():
    result = assess(order_input(order__total=90000, customer__previous_average=15000))
    assert points(result, "order_value") == 20
    assert "times this customer's average" in next(c["detail"] for c in result["checks"] if c["key"] == "order_value")


@pytest.mark.parametrize("hours,expected", [(2, 20), (30, 10), (24 * 30, 0)])
def test_new_account(hours, expected):
    assert points(assess(order_input(customer__account_age_hours=hours)), "new_account") == expected


@pytest.mark.parametrize("failed,expected", [(0, 0), (1, 8), (2, 15), (4, 22), (6, 25)])
def test_failed_payment_attempts(failed, expected):
    assert points(assess(order_input(customer__failed_payments_last_hour=failed)), "payment_attempts") == expected


def test_quantity_of_expensive_product():
    assert points(assess(order_input(order__max_quantity=3, order__max_quantity_unit_price=89999)), "quantity") == 15
    assert points(assess(order_input(order__max_quantity=3, order__max_quantity_unit_price=3999)), "quantity") == 0
    assert points(assess(order_input(order__max_quantity=6, order__max_quantity_unit_price=3999)), "quantity") == 10


@pytest.mark.parametrize("others,expected", [(0, 0), (1, 15), (3, 30)])
def test_shared_address(others, expected):
    assert points(assess(order_input(address__other_accounts=others)), "shared_address") == expected


def test_night_order_only_counts_when_unusual():
    assert points(assess(order_input(order__hour=2, order__time="02:44")), "time_of_order") == 8
    assert points(assess(order_input(order__hour=2, customer__night_orders_before=3)), "time_of_order") == 0


def test_new_delivery_city():
    assert points(assess(order_input(order__city="Quetta")), "delivery_city") == 10


def test_score_is_capped_and_sorted():
    result = assess(order_input(order__total=400000, customer__account_age_hours=1, customer__previous_orders=0,
                                customer__failed_payments_last_hour=6, address__other_accounts=4,
                                order__max_quantity=4, order__max_quantity_unit_price=95000))
    assert result["score"] == 100
    assert [c["points"] for c in result["checks"]] == sorted((c["points"] for c in result["checks"]), reverse=True)


def test_fraud_workflow_decisions_follow_thresholds():
    low = run_task("fraud_check", order_input())
    assert low["status"] == "COMPLETED"
    assert low["output"]["decision"] == "accept"
    assert low["agents_involved"] == ["orchestrator", "fraud_detection", "result_aggregator"]

    held = run_task("fraud_check", order_input(customer__account_age_hours=2, customer__failed_payments_last_hour=4))
    assert held["output"]["score"] == 42
    assert held["output"]["decision"] == "review"

    strict = order_input(customer__account_age_hours=2, customer__failed_payments_last_hour=4)
    strict["thresholds"] = {"review": 20, "alert": 40}
    assert run_task("fraud_check", strict)["output"]["decision"] == "alert"


# ------------------------------------------------------------------ forecasting
MONTHS = [add_months("2025-01", i) for i in range(24)]
SEASON = [0.9, 0.85, 1.1, 0.95, 0.9, 1.05, 0.9, 1.0, 0.95, 1.0, 1.3, 1.1]


def series(base, growth):
    return [base * (1 + growth * t / 12) * SEASON[t % 12] for t in range(24)]


def test_helpers():
    assert add_months("2026-11", 3) == "2027-02"
    a, b = line_fit([1, 3, 5, 7])
    assert (round(a, 6), round(b, 6)) == (1, 2)


def test_seasonal_index_recovers_the_pattern():
    totals = [a + b for a, b in zip(series(100, 0.1), series(40, 0))]
    index = seasonal_index(totals, MONTHS)
    assert round(sum(index) / 12, 6) == 1
    assert index.index(max(index)) == 10  # November
    assert index[10] == pytest.approx(1.3 / (sum(SEASON) / 12), rel=0.05)


def test_forecast_of_a_clean_series_is_accurate():
    data = {"months": MONTHS, "horizon": 3, "products": [
        {"id": 1, "name": "Growing", "units": series(100, 0.2)},
        {"id": 2, "name": "Falling", "units": series(50, -0.2)},
    ]}
    result = forecast(data)
    growing = next(r for r in result["rows"] if r["id"] == 1)
    assert growing["trendPerYear"] > 0.1
    assert growing["accuracy"] > 95
    # January 2027 (month 24) follows the January pattern: lower than December.
    assert growing["forecast"][0] < series(100, 0.2)[23]
    assert result["future"] == ["2027-01", "2027-02", "2027-03"]


def test_backtest_never_sees_the_month_it_predicts():
    units = series(100, 0)
    units[23] = 1000  # a shock in the last month
    result = forecast({"months": MONTHS, "horizon": 1, "products": [{"id": 1, "name": "A", "units": units}]})
    predicted_last = result["rows"][0]["backtest"][23]
    assert predicted_last < 200  # the prediction was made before the shock


def test_forecast_workflow_output():
    data = {"months": MONTHS, "horizon": 6, "products": [
        {"id": 1, "name": "Growing", "units": series(100, 0.2)},
        {"id": 2, "name": "Falling", "units": series(50, -0.2)},
    ]}
    result = run_task("sales_forecast", data)
    assert result["status"] == "COMPLETED"
    out = result["output"]
    assert len(out["series"]["forecast"]) == 6
    assert all(lo <= f <= hi for lo, f, hi in zip(out["series"]["low"], out["series"]["forecast"], out["series"]["high"]))
    widths = [hi - lo for lo, hi in zip(out["series"]["low"], out["series"]["high"])]
    assert widths[-1] > widths[0]
    assert out["summary"]["backtestMonths"] == 12
    assert any("Growing is growing fastest" in i for i in out["insights"])
    assert any("Falling is falling" in i for i in out["insights"])

    single = run_task("sales_forecast", {**data, "product_id": 2})["output"]
    assert single["total"] == 1 and single["products"][0]["id"] == 2


def test_forecast_input_is_validated(client, auth_headers):
    bad = {"months": MONTHS, "horizon": 3, "products": [{"id": 1, "name": "A", "units": [1, 2]}]}
    res = client.post("/workflows/run", json={"task_type": "sales_forecast", "input": bad}, headers=auth_headers)
    assert res.status_code == 422
