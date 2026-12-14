"""grading/decision.py: the decision step of grading, with a fake
`BaseDecisionModel` (no network)."""

from langchain_core.decisions import BaseDecisionModel, Choice, ClassifierResponse

from aitana.grading.decision import (
    QUESTION_KEY,
    DecisionSetup,
    build_question,
    build_state,
    decide_level,
    final_grade,
)
from aitana.grading.models import DEFAULT_GRADING_SCALE, Grade, GradeDecision, GradingLevel, Question


class FakeDecisionModel(BaseDecisionModel):
    """Answers with fixed probabilities; records what it was asked."""

    model: str = "fake/decide-1"
    probabilities: dict[str, float] = {}
    # Per student answer (`state["student_answer"]`), overriding `probabilities`.
    by_answer: dict[str, dict[str, float]] = {}
    fail: str | None = None
    calls: list = []

    @property
    def _provider(self) -> str:
        return "fake"

    def _classify(self, state, questions):
        self.calls.append((state, questions))
        if self.fail:
            raise RuntimeError(self.fail)
        probabilities = self.by_answer.get(state["student_answer"], self.probabilities)
        choice = max(probabilities, key=probabilities.get)
        return ClassifierResponse.model_validate(
            {
                "model": self.model,
                "answers": {
                    QUESTION_KEY: {
                        "type": "choice",
                        "choice": choice,
                        "probabilities": probabilities,
                        "confidence": probabilities[choice],
                    }
                },
                "usage": {"input_tokens": 100, "output_tokens": 1},
            }
        )


LLM_GRADE = Grade(
    level="solid",
    feedback="Nice start! Add something about images.",
    teacher_feedback="Explains containers, but never mentions images.",
)


def _question(**fields) -> Question:
    return Question(id="q1", title="Q1", question="What is Docker?", rubric="Mentions containers.", **fields)


def test_build_question_lists_levels_worst_to_best_without_scores():
    scale = [
        GradingLevel(id="good", description="Good.", score=2),
        GradingLevel(id="none", description="Nothing.", score=0),
        GradingLevel(id="meh", description="Meh.", score=1),
    ]
    question = build_question(scale)
    assert isinstance(question, Choice)
    assert list(question.criteria) == ["none", "meh", "good"]
    assert question.criteria["good"] == "Good."


def test_build_state_has_the_feedback_but_never_the_llm_level():
    state = build_state(_question(), "Containers!", LLM_GRADE.feedback)
    assert state == {
        "question": "What is Docker?",
        "grading_instructions": "Mentions containers.",
        "student_answer": "Containers!",
        "grader_feedback": LLM_GRADE.feedback,
    }
    full = build_state(
        _question(context="Lab 1", model_answer="A runtime", expected_points=["images"]),
        "x",
        "fb",
        rubric_context="BDM labs",
    )
    assert full["assignment_context"] == "BDM labs"
    assert full["question_context"] == "Lab 1"
    assert full["model_answer"] == "A runtime"
    assert full["points_a_good_answer_covers"] == ["images"]


async def test_decide_level_picks_the_level_and_records_the_llm_one():
    model = FakeDecisionModel(probabilities={"almost_there": 0.7, "solid": 0.3}, calls=[])
    decision = await decide_level(model, "fake", _question(), "Containers!", LLM_GRADE, DEFAULT_GRADING_SCALE)
    assert decision.error is None
    assert decision.choice == "almost_there"
    assert decision.llm_level == "solid"
    assert decision.provider == "fake" and decision.model == "fake/decide-1"
    assert decision.probabilities == {"not_attempted": 0.0, "some_effort": 0.0, "almost_there": 0.7, "solid": 0.3}
    assert decision.usage["input_tokens"] == 100
    assert decision.decided_at is not None

    [(state, questions)] = model.calls
    assert state["grader_feedback"] == LLM_GRADE.teacher_feedback
    assert LLM_GRADE.feedback not in str(state), "the student-facing feedback must never reach the decision model"
    assert "solid" not in str(state), "the LLM's level must never reach the decision model"
    assert list(questions) == [QUESTION_KEY]


async def test_decide_level_records_failures_instead_of_raising():
    model = FakeDecisionModel(fail="boom", calls=[])
    decision = await decide_level(model, "fake", _question(), "x", LLM_GRADE, DEFAULT_GRADING_SCALE)
    assert decision.error == "boom"
    assert decision.choice is None and decision.llm_level == "solid"


async def test_decide_level_rejects_a_level_outside_the_scale():
    model = FakeDecisionModel(probabilities={"excellent": 1.0}, calls=[])
    decision = await decide_level(model, "fake", _question(), "x", LLM_GRADE, DEFAULT_GRADING_SCALE)
    assert "unknown level" in decision.error


def test_final_grade_takes_the_decision_level_and_the_llm_feedback():
    decision = GradeDecision(provider="fake", model="m", llm_level="solid", choice="some_effort")
    assert final_grade(LLM_GRADE, decision) == Grade(
        level="some_effort", feedback=LLM_GRADE.feedback, teacher_feedback=LLM_GRADE.teacher_feedback
    )


async def test_decide_level_falls_back_to_feedback_for_legacy_grades():
    legacy = Grade(level="solid", feedback="Old single feedback.")
    model = FakeDecisionModel(probabilities={"solid": 1.0}, calls=[])
    await decide_level(model, "fake", _question(), "x", legacy, DEFAULT_GRADING_SCALE)
    assert model.calls[0][0]["grader_feedback"] == "Old single feedback."


def test_final_grade_falls_back_to_the_llm_level():
    failed = GradeDecision(provider="fake", model="m", llm_level="solid", error="down")
    assert final_grade(LLM_GRADE, failed) == LLM_GRADE
    assert final_grade(LLM_GRADE, None) == LLM_GRADE


async def test_unconfigured_setup_records_why_on_every_decision():
    setup = DecisionSetup.from_config(None, None)
    assert setup.model is None and "DECISION_PROVIDER" in setup.error
    decision = await setup.decide(_question(), "x", LLM_GRADE, DEFAULT_GRADING_SCALE)
    assert decision.error.startswith("Decision model unavailable")
    assert decision.llm_level == "solid" and decision.choice is None


async def test_decision_records_audit_info():
    model = FakeDecisionModel(probabilities={"almost_there": 0.7, "solid": 0.3}, calls=[])
    decision = await decide_level(
        model, "fake", _question(), "Containers!", LLM_GRADE, DEFAULT_GRADING_SCALE, configured_from="registry"
    )
    info = decision.info
    assert info["provider"] == "fake" and info["model"] == "fake/decide-1"
    assert "model_reported" not in info  # the provider reported the configured model
    assert info["tokens"] == {"input": 100, "output": 1, "total": 101}
    assert info["configured_in"] == "Settings > Models"
    assert info["provider_details"]["confidence"] == 0.7
    assert info["graded_at"] == decision.decided_at.isoformat()
    assert "cost" not in info


async def test_unusable_setup_still_records_provenance():
    setup = DecisionSetup.from_config("openrouter", None, configured_from="registry")
    decision = await setup.decide(_question(), "x", LLM_GRADE, DEFAULT_GRADING_SCALE)
    assert decision.info["configured_in"] == "Settings > Models"
    assert "unavailable" in decision.info["provider_details"]["error"]
    assert "tokens" not in decision.info
