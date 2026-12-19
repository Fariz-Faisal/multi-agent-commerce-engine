"""
Agent and workflow registry - the extension point of the coordination layer.

* Agents are registered by key.
* Workflows map a TASK TYPE (e.g. "product_search") to a LangGraph builder.

Adding a future module (for example Smart Recommendations) means:
  1. write RecommendationAgent(BaseAgent) in app/agents/
  2. registry.register_agent(RecommendationAgent())
  3. registry.register_workflow(WorkflowDefinition("recommendations", ...))
  4. insert the agent row into the `agents` table (database seed)
No existing agent or workflow needs to change.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from app.agents.base import BaseAgent


@dataclass
class WorkflowDefinition:
    task_type: str
    name: str
    description: str
    builder: Callable[["AgentRegistry"], object]  # returns a compiled LangGraph graph
    agents: list[str] = field(default_factory=list)
    primary_agent: str = "orchestrator"


class AgentRegistry:
    def __init__(self):
        self._agents: dict[str, BaseAgent] = {}
        self._workflows: dict[str, WorkflowDefinition] = {}
        self._compiled: dict[str, object] = {}
        # The orchestrator's second decision point (result review) uses the same agent key.
        self.result_evaluator: BaseAgent | None = None

    # ---- agents ---------------------------------------------------------
    def register_agent(self, agent: BaseAgent) -> None:
        if agent.key in self._agents:
            raise ValueError(f"Agent '{agent.key}' is already registered.")
        self._agents[agent.key] = agent

    def agent(self, key: str) -> BaseAgent:
        return self._agents[key]

    def agents(self) -> list[BaseAgent]:
        return list(self._agents.values())

    # ---- workflows ------------------------------------------------------
    def register_workflow(self, workflow: WorkflowDefinition) -> None:
        missing = [a for a in workflow.agents if a not in self._agents]
        if missing:
            raise ValueError(f"Workflow '{workflow.task_type}' uses unregistered agents: {missing}")
        self._workflows[workflow.task_type] = workflow

    def workflow(self, task_type: str) -> WorkflowDefinition | None:
        return self._workflows.get(task_type)

    def workflows(self) -> list[WorkflowDefinition]:
        return list(self._workflows.values())

    def compiled(self, task_type: str):
        if task_type not in self._compiled:
            self._compiled[task_type] = self._workflows[task_type].builder(self)
        return self._compiled[task_type]
