"""
Fraud Detection (Module 8).

Fraud check workflow (task type "fraud_check"):

    START -> [orchestrator] -> [fraud_detection] -> [result_aggregator] -> END

The Fraud Detection Agent scores one new order from 0 to 100. The score is
the sum of the points of seven checks, so every point can be explained to the
administrator who reviews the order:

  check             most points  what it looks at
  order_value       25           statistical outlier test: how many standard
                                 deviations the order value lies above the
                                 platform's usual value (on a log scale,
                                 because order values are skewed), and the
                                 customer's own average
  new_account       20           account age when the order was placed
  payment_attempts  25           declined card payments in the hour before
  quantity          15           many units of one expensive product
  shared_address    30           the same address used by other accounts
  time_of_order      8           placed at night, unlike earlier orders
  delivery_city     10           a city the customer never ordered to before

The Result Aggregator compares the score with the administrator's thresholds:
below "review" the order is accepted, from "review" it is held for a
decision, and from "alert" an alert is shown as well.

Technique: weighted rule checks plus a z-score outlier test. The weights are
documented above and in the tests, so the behaviour is fully predictable.
"""
from __future__ import annotations

import math

from app.agents.base import BaseAgent
from app.orchestration.trace import TraceRecorder

EXPENSIVE_ITEM = 20000  # PKR; a unit price from which a large quantity is unusual


def rs(value: float) -> str:
    return f"Rs {round(value):,}"


def age_text(hours: float) -> str:
    if hours < 1:
        return "less than an hour"
    if hours < 48:
        n = round(hours)
        return f"{n} hour{'s' if n != 1 else ''}"
    days = hours / 24
    if days < 60:
        return f"{round(days)} days"
    months = round(days / 30)
    if months < 24:
        return f"{months} months"
    return f"{round(days / 365)} years"


def check(key: str, label: str, points: int, detail: str) -> dict:
    return {"key": key, "label": label, "points": points, "detail": detail}


def order_value_check(order: dict, customer: dict, platform: dict) -> dict:
    total = order["total"]
    points, detail = 0, f"{rs(total)} is a normal order value."
    if platform["order_count"] >= 20 and platform.get("log_std"):
        typical = math.exp(platform["log_mean"])
        z = (math.log(total) - platform["log_mean"]) / platform["log_std"]
        if z >= 2.5:
            points = 25
            detail = f"{rs(total)} is far above the usual order value of about {rs(typical)} ({z:.1f} standard deviations)."
        elif z >= 1.5:
            points = 15
            detail = f"{rs(total)} is above the usual order value of about {rs(typical)} ({z:.1f} standard deviations)."
        else:
            detail = f"{rs(total)} is close to the usual order value of about {rs(typical)}."
    elif total >= 250000:
        # Too few orders on the platform for statistics: use a fixed limit instead.
        points, detail = 20, f"{rs(total)} is a very high order value."
    elif total >= 150000:
        points, detail = 10, f"{rs(total)} is a high order value."

    average = customer.get("previous_average")
    if customer["previous_orders"] >= 3 and average and total >= 4 * average and points < 20:
        points = 20
        detail = f"{rs(total)} is {total / average:.0f} times this customer's average order of {rs(average)}."
    return check("order_value", "Order value", points, detail)


def new_account_check(customer: dict) -> dict:
    hours = customer["account_age_hours"]
    if hours < 24:
        return check("new_account", "New account", 20, f"The account was created {age_text(hours)} before the order.")
    if hours < 24 * 7:
        return check("new_account", "New account", 10, f"The account was created {age_text(hours)} before the order.")
    return check("new_account", "New account", 0, f"The account is {age_text(hours)} old.")


def payment_attempts_check(order: dict, customer: dict) -> dict:
    n = customer["failed_payments_last_hour"]
    points = 0 if n == 0 else 8 if n == 1 else 15 if n == 2 else 22 if n < 5 else 25
    if n == 0:
        detail = "Paid on the first attempt." if order["payment_method"] == "card" else "Cash on delivery, no declined card before it."
    else:
        span = customer.get("failed_payments_minutes")
        within = f" within {max(1, round(span))} minutes" if span is not None and n > 1 else ""
        detail = f"{n} declined card payment{'s' if n > 1 else ''}{within} in the hour before this order."
    return check("payment_attempts", "Several payment attempts", points, detail)


def quantity_check(order: dict) -> dict:
    q, price = order["max_quantity"], order["max_quantity_unit_price"]
    if price >= EXPENSIVE_ITEM and q >= 3:
        return check("quantity", "Quantity", 15, f"{q} units of the same product at {rs(price)} each.")
    if price >= EXPENSIVE_ITEM and q == 2:
        return check("quantity", "Quantity", 5, f"2 units of the same product at {rs(price)} each.")
    if q >= 5:
        return check("quantity", "Quantity", 10, f"{q} units of the same product in one order.")
    return check("quantity", "Quantity", 0, "Usual quantities.")


def shared_address_check(address: dict) -> dict:
    k = address["other_accounts"]
    if k >= 2:
        return check("shared_address", "Delivery address", 30, f"The same address was used by {k} other accounts in the last 30 days.")
    if k == 1:
        return check("shared_address", "Delivery address", 15, "The same address was used by 1 other account in the last 30 days.")
    return check("shared_address", "Delivery address", 0, "The address has not been used by other accounts.")


def time_of_order_check(order: dict, customer: dict) -> dict:
    hour = order["hour"]
    if hour < 5:
        clock = order.get("time") or f"{hour}:00"
        if customer["previous_orders"] == 0:
            return check("time_of_order", "Time of order", 5, f"Placed at {clock} at night, as the first order of this account.")
        if customer["night_orders_before"] == 0:
            return check("time_of_order", "Time of order", 8, f"Placed at {clock} at night, unlike earlier orders.")
        return check("time_of_order", "Time of order", 0, f"Placed at {clock} at night, like earlier orders of this customer.")
    return check("time_of_order", "Time of order", 0, "Placed at a usual time.")


def delivery_city_check(order: dict, customer: dict) -> dict:
    cities = customer.get("previous_cities") or []
    if customer["previous_orders"] >= 2 and cities and order["city"] not in cities:
        return check("delivery_city", "Delivery city", 10,
                     f"Delivery to {order['city']}; earlier orders went to {', '.join(cities[:3])}.")
    return check("delivery_city", "Delivery city", 0, "The delivery city matches earlier orders." if cities else "No earlier orders to compare with.")


def assess(task_input: dict) -> dict:
    order, customer = task_input["order"], task_input["customer"]
    checks = [
        order_value_check(order, customer, task_input["platform"]),
        new_account_check(customer),
        payment_attempts_check(order, customer),
        quantity_check(order),
        shared_address_check(task_input["address"]),
        time_of_order_check(order, customer),
        delivery_city_check(order, customer),
    ]
    checks.sort(key=lambda c: -c["points"])
    return {"checks": checks, "score": min(100, sum(c["points"] for c in checks))}


class FraudDetectionAgent(BaseAgent):
    key = "fraud_detection"
    name = "Fraud Detection Agent"
    module = "Fraud Detection"
    technique = "Weighted rule checks plus a z-score outlier test on the order value"
    description = "Scores a new order from 0 to 100 and explains every point."

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        return {"assessment": assess(state["input"])}

    def input_summary(self, state: dict) -> dict:
        order = state["input"]["order"]
        return {"total": order["total"], "payment_method": order["payment_method"], "city": order["city"]}

    def output_summary(self, update: dict) -> dict:
        a = update["assessment"]
        return {"score": a["score"], "raised": [c["key"] for c in a["checks"] if c["points"]]}

    def message(self, update: dict) -> str:
        a = update["assessment"]
        raised = [c for c in a["checks"] if c["points"]]
        if not raised:
            return "Risk score 0: no check raised a concern."
        return f"Risk score {a['score']} from {len(raised)} check(s): " + ", ".join(f"{c['label']} +{c['points']}" for c in raised) + "."


class FraudRouter(BaseAgent):
    key = "orchestrator"
    name = "Orchestrator"
    module = "AI Agent Coordination"
    technique = "Rule-based routing in a LangGraph state machine"
    description = "Routes fraud checks."
    record_completion = False

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        return {}

    def after_success(self, update, recorder, started_at, started_perf):
        recorder.record_instant(
            agent_key=self.key, event_type="ROUTED",
            message="New order -> routed to fraud_detection for a risk score before it is released to the seller.",
            output={"next_agent": "fraud_detection"},
        )


class FraudAggregator(BaseAgent):
    key = "result_aggregator"
    name = "Result Aggregator"
    module = "AI Agent Coordination"
    technique = "Deterministic aggregation of agent outputs"
    description = "Turns the risk score into a decision."
    record_completion = False

    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        a, t = state["assessment"], state["input"]["thresholds"]
        score = a["score"]
        level = "high" if score >= t["alert"] else "medium" if score >= t["review"] else "low"
        decision = {"high": "alert", "medium": "review", "low": "accept"}[level]
        raised = [c for c in a["checks"] if c["points"]]
        text = {
            "accept": "The order is accepted.",
            "review": "The order is held for an administrator's decision.",
            "alert": "The order is held and an alert is shown to administrators.",
        }[decision]
        return {"output": {
            "score": score,
            "level": level,
            "decision": decision,
            "thresholds": t,
            "checks": a["checks"],
            "strongest": raised[0]["detail"] if raised else None,
            "message": f"Risk score {score} ({level}). {text}",
            "total": len(raised),
        }}

    def after_success(self, update, recorder, started_at, started_perf):
        out = update["output"]
        recorder.record(
            agent_key=self.key, event_type="RESULT_COMBINED", status="COMPLETED",
            message=f"Score {out['score']} against thresholds review {out['thresholds']['review']} / alert {out['thresholds']['alert']}: {out['decision'].upper()}.",
            started_at=started_at, started_perf=started_perf,
            output={"score": out["score"], "level": out["level"], "decision": out["decision"]},
        )
