"""
Execution trace for one task.

Every agent action is recorded as a step with timing, input summary and
output summary. The Express backend stores these steps in the
agent_task_steps table, which the admin Agent Monitor displays as a timeline.

Event types match the database constraint:
  ROUTED, AGENT_COMPLETED, AGENT_FAILED, RESULT_COMBINED
(TASK_RECEIVED / TASK_COMPLETED / TASK_FAILED are recorded by Express,
which owns the task lifecycle.)
"""
from __future__ import annotations

import time
from datetime import datetime, timezone


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class TraceRecorder:
    def __init__(self):
        self.steps: list[dict] = []
        self.agents_involved: list[str] = []

    def record(
        self,
        *,
        agent_key: str,
        event_type: str,
        status: str,
        message: str,
        started_at: str,
        started_perf: float,
        input: dict | None = None,
        output: dict | None = None,
    ) -> dict:
        step = {
            "agent_key": agent_key,
            "event_type": event_type,
            "status": status,
            "message": message,
            "input": input,
            "output": output,
            "started_at": started_at,
            "completed_at": utc_now_iso(),
            "duration_ms": round((time.perf_counter() - started_perf) * 1000, 2),
        }
        self.steps.append(step)
        if agent_key not in self.agents_involved:
            self.agents_involved.append(agent_key)
        return step

    def record_instant(self, *, agent_key: str, event_type: str, message: str, output: dict | None = None) -> dict:
        now = utc_now_iso()
        return self.record(
            agent_key=agent_key,
            event_type=event_type,
            status="COMPLETED",
            message=message,
            started_at=now,
            started_perf=time.perf_counter(),
            output=output,
        )
