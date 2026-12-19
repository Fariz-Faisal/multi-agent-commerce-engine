"""
Base class for every specialized agent.

An agent is a unit with a single responsibility. It reads what it needs
from the shared LangGraph state, does its work, and returns ONLY the state
fields it changes. This shared state is how agents pass information to each
other (e.g. the Query Understanding Agent's requirements are read by the
Product Search Agent).

Calling an agent automatically records an AGENT_COMPLETED or AGENT_FAILED
step (with timing, input and output summaries) in the task trace.

To add a future agent (e.g. Recommendation Agent): subclass BaseAgent,
implement `execute`, and register it in app/orchestration/registry.py.
"""
from __future__ import annotations

import time
from abc import ABC, abstractmethod

from langchain_core.runnables import RunnableConfig

from app.orchestration.trace import TraceRecorder, utc_now_iso


class AgentExecutionError(Exception):
    def __init__(self, agent_key: str, original: Exception):
        super().__init__(f"{agent_key} failed: {original}")
        self.agent_key = agent_key
        self.original = original


class BaseAgent(ABC):
    key: str = ""
    name: str = ""
    description: str = ""
    module: str = ""
    technique: str = ""  # honest label: rule-based / statistical IR / orchestration

    # Decision-only steps (routing, aggregation) log their own event instead
    # of a generic AGENT_COMPLETED step.
    record_completion: bool = True

    @abstractmethod
    def execute(self, state: dict, recorder: TraceRecorder) -> dict:
        """Do the work; return the state fields to update.
        Keys starting with "_" are private notes for after_success() and are
        removed before the update reaches the shared state."""

    def after_success(self, update: dict, recorder: TraceRecorder, started_at: str, started_perf: float) -> None:
        """Optional hook to log extra events (e.g. ROUTED) after the agent finishes."""

    def input_summary(self, state: dict) -> dict:
        return {}

    def output_summary(self, update: dict) -> dict:
        return {}

    def message(self, update: dict) -> str:
        return f"{self.name} completed."

    # LangGraph calls this
    def __call__(self, state: dict, config: RunnableConfig) -> dict:
        recorder: TraceRecorder = config["configurable"]["recorder"]
        started_at, started_perf = utc_now_iso(), time.perf_counter()
        summary_in = self.input_summary(state)
        try:
            update = self.execute(state, recorder)
        except Exception as error:  # noqa: BLE001 - recorded, then re-raised
            recorder.record(
                agent_key=self.key,
                event_type="AGENT_FAILED",
                status="FAILED",
                message=f"{self.name} failed: {error}",
                started_at=started_at,
                started_perf=started_perf,
                input=summary_in,
                output={"error": str(error), "type": type(error).__name__},
            )
            raise AgentExecutionError(self.key, error) from error

        if self.record_completion:
            recorder.record(
                agent_key=self.key,
                event_type="AGENT_COMPLETED",
                status="COMPLETED",
                message=self.message(update),
                started_at=started_at,
                started_perf=started_perf,
                input=summary_in,
                output=self.output_summary(update),
            )
        self.after_success(update, recorder, started_at, started_perf)
        return {k: v for k, v in update.items() if not k.startswith("_")}

    def info(self) -> dict:
        return {
            "key": self.key,
            "name": self.name,
            "description": self.description,
            "module": self.module,
            "technique": self.technique,
        }
