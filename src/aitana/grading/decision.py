"""The decision step of grading: the final level of every graded answer.

Grading one answer is two steps:

1. the grading LLM (`grading.grade_answer`) reads the answer and writes the
   internal teacher feedback (critical, never shown to students) -- it also
   proposes a level, kept for the record only;
2. a "System One" decision model (`langchain_core.decisions.BaseDecisionModel`,
   built by `llm.get_decision_model`) reads the question material, the
   student's answer and that teacher feedback -- **not** the LLM's level, and
   never the student-facing feedback -- and picks
   one of the rubric's grading levels, with a probability for every level.

That pick is the answer's level (`final_grade`): the consensus between the
two models is the decision model judging the case the LLM made in its
teacher feedback, not a yes/no check of the LLM's level. Images are never sent to
the decision model (text only).

Pure (no `db/`), like the rest of `grading/`. `decide_level` never raises: a
failure is recorded on the returned `GradeDecision` (`error`) and the grade
keeps the LLM's level, so a decision-model outage never costs the grading --
the decision can be re-run on its own later.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from langchain_core.decisions import Choice

from .models import Grade, GradeDecision, GradingLevel, Question, ordered_levels

if TYPE_CHECKING:
    from langchain_core.decisions import BaseDecisionModel

logger = logging.getLogger(__name__)

QUESTION_KEY = "grade"

_INSTRUCTIONS = (
    "You are deciding the grade of a student's answer to a lab or exam question. "
    "`grader_feedback` is a grader's critical, internal assessment of `student_answer`; "
    "check it against the question, the grading instructions and the answer itself. "
    "Which grading level does `student_answer` deserve?"
)


def build_state(
    question: Question,
    student_answer: str,
    teacher_feedback: str,
    *,
    rubric_context: str | None = None,
) -> dict[str, Any]:
    """The decision model's input: the same question material the grading
    LLM's system prompt is built from (`grading.build_system_prompt`), the
    answer, and the grading LLM's teacher feedback. Unset optional fields are
    left out. Never the LLM's level, the student-facing feedback or images."""
    state: dict[str, Any] = {}
    if rubric_context and rubric_context.strip():
        state["assignment_context"] = rubric_context.strip()
    state["question"] = question.question.strip()
    if question.context:
        state["question_context"] = question.context.strip()
    state["grading_instructions"] = question.rubric.strip()
    if question.model_answer:
        state["model_answer"] = question.model_answer.strip()
    if question.expected_points:
        state["points_a_good_answer_covers"] = list(question.expected_points)
    state["student_answer"] = student_answer
    state["grader_feedback"] = teacher_feedback
    return state


def teacher_text(grade: Grade) -> str:
    """What the decision model reads as the grader's assessment."""
    return grade.teacher_feedback or grade.feedback or ""


def build_question(grading_scale: list[GradingLevel]) -> Choice:
    """One `Choice` over the scale's level ids, worst to best (the same
    order the grading prompt lists them in), described by their
    descriptions. Scores never reach a model."""
    return Choice(
        instructions=_INSTRUCTIONS,
        criteria={level.id: level.description for level in ordered_levels(grading_scale)},
    )


async def decide_level(
    decision_model: BaseDecisionModel,
    provider: str,
    question: Question,
    student_answer: str,
    llm_grade: Grade,
    grading_scale: list[GradingLevel],
    *,
    rubric_context: str | None = None,
    configured_from: str | None = None,
) -> GradeDecision:
    """Ask the decision model for the level, given the LLM's teacher feedback
    (not its level, recorded as `llm_level` only; a grade written before
    teacher feedback existed falls back to its `feedback`). `configured_from`
    (`"registry"`: Settings > Models) is recorded in `info` as provenance."""
    decision = GradeDecision(provider=provider, model=decision_model.model, llm_level=llm_grade.level)
    start = time.perf_counter()
    response = None
    try:
        response = await decision_model.ainvoke(
            {
                "state": build_state(question, student_answer, teacher_text(llm_grade), rubric_context=rubric_context),
                "questions": {QUESTION_KEY: build_question(grading_scale)},
            }
        )
        answer = response.choices.get(QUESTION_KEY)
        if answer is None:
            raise ValueError("the decision model returned no answer")
        valid = [level.id for level in grading_scale]
        if answer.choice not in valid:
            raise ValueError(f"the decision model chose an unknown level {answer.choice!r}")
        decision.choice = answer.choice
        decision.probabilities = {level: float(answer.probabilities.get(level, 0.0)) for level in valid}
        decision.confidence = answer.confidence
        if response.model:
            decision.model = response.model
        usage: dict[str, Any] = dict(response.usage) if response.usage else {}
        if (cost := getattr(response, "cost", None)) is not None:
            usage["cost"] = cost
        decision.usage = usage or None
    except Exception as exc:  # noqa: BLE001 -- recorded on the decision, the LLM's level stands
        logger.warning("%s: grading decision failed: %s", question.id, exc)
        decision.error = str(exc) or type(exc).__name__
    decision.elapsed_seconds = time.perf_counter() - start
    decision.decided_at = datetime.now(UTC)
    decision.info = decision_info(
        decision, configured_model=decision_model.model, response=response, configured_from=configured_from
    )
    return decision


_CONFIGURED_FROM_LABELS = {"registry": "Settings > Models"}


def decision_info(
    decision: GradeDecision,
    *,
    configured_model: str,
    response: Any = None,
    configured_from: str | None = None,
) -> dict[str, Any]:
    """Compact audit info for one decision, the same sparse shape as
    `grading.build_grading_info` (`provider`, `model`, `model_reported`,
    `graded_at`, `elapsed_seconds`, `tokens`, `cost`, `provider_details`),
    so the frontend's grading-details tooltip renders it unchanged. Keys are
    only present when there's something to say."""
    info: dict[str, Any] = {
        "provider": decision.provider,
        "model": configured_model,
        "graded_at": (decision.decided_at or datetime.now(UTC)).isoformat(),
        "elapsed_seconds": round(decision.elapsed_seconds, 3),
    }
    if configured_from in _CONFIGURED_FROM_LABELS:
        info["configured_in"] = _CONFIGURED_FROM_LABELS[configured_from]
    if decision.model and decision.model != configured_model:
        info["model_reported"] = decision.model
    usage = decision.usage or {}
    counts = {
        "input": usage.get("input_tokens"),
        "output": usage.get("output_tokens"),
        "total": usage.get("total_tokens"),
        **(usage.get("input_token_details") or {}),
        **(usage.get("output_token_details") or {}),
    }
    tokens = {k: v for k, v in counts.items() if isinstance(v, int) and not isinstance(v, bool)}
    if tokens and "total" not in tokens and {"input", "output"} <= tokens.keys():
        tokens["total"] = tokens["input"] + tokens["output"]
    if tokens:
        info["tokens"] = tokens
    if isinstance(cost := usage.get("cost"), int | float):
        info["cost"] = cost
    details: dict[str, Any] = {}
    if (request_id := getattr(response, "request_id", None)) is not None:
        details["request_id"] = request_id
    if decision.confidence is not None:
        details["confidence"] = round(decision.confidence, 4)
    if decision.error:
        details["error"] = decision.error
    if details:
        info["provider_details"] = details
    return info


def failed_decision(
    provider: str, model: str, llm_level: str, error: str, *, configured_from: str | None = None
) -> GradeDecision:
    """A decision that couldn't even be attempted (no usable decision model)."""
    decision = GradeDecision(
        provider=provider, model=model, llm_level=llm_level, error=error, decided_at=datetime.now(UTC)
    )
    decision.info = decision_info(decision, configured_model=model, configured_from=configured_from)
    return decision


def final_grade(llm_grade: Grade, decision: GradeDecision | None) -> Grade:
    """The answer's grade: the LLM's feedback texts with the decision model's
    level -- or the LLM's own level when there was no (successful)
    decision."""
    if decision is None or decision.choice is None:
        return llm_grade
    return Grade(level=decision.choice, feedback=llm_grade.feedback, teacher_feedback=llm_grade.teacher_feedback)


@dataclass
class DecisionSetup:
    """The deployment's decision model, built once per grading run or
    request (`from_config`). `model` is `None` when it can't be used
    (`error` says why): every decision then records that error instead of
    failing anything."""

    provider: str
    model_name: str
    model: BaseDecisionModel | None = None
    error: str | None = None
    # Where the configuration came from ("registry"), recorded
    # on every decision's `info` as provenance.
    configured_from: str | None = None

    @classmethod
    def from_config(
        cls, provider: str | None, model: str | None, timeout: float = 60.0, *, configured_from: str | None = None
    ) -> DecisionSetup:
        """Build from the resolved configuration (passed in: this module
        reads no configuration itself)."""
        from .llm import decision_provider_unavailable_reason, get_decision_model

        setup = cls(provider=provider or "", model_name=model or "", configured_from=configured_from)
        if (reason := decision_provider_unavailable_reason(provider, model)) is not None:
            setup.error = f"Decision model unavailable: {reason}"
            return setup
        try:
            setup.model = get_decision_model(setup.provider, setup.model_name, timeout=timeout)
        except Exception as exc:  # noqa: BLE001 -- recorded on every decision
            setup.error = f"Decision model unavailable: {exc}"
        return setup

    async def decide(
        self,
        question: Question,
        student_answer: str,
        llm_grade: Grade,
        grading_scale: list[GradingLevel],
        *,
        rubric_context: str | None = None,
    ) -> GradeDecision:
        if self.model is None:
            return failed_decision(
                self.provider,
                self.model_name,
                llm_grade.level,
                self.error or "Decision model unavailable",
                configured_from=self.configured_from,
            )
        return await decide_level(
            self.model,
            self.provider,
            question,
            student_answer,
            llm_grade,
            grading_scale,
            rubric_context=rubric_context,
            configured_from=self.configured_from,
        )
