"""The decision step, API side: the `/llm/decision-models` registry, `POST
/rubrics/{id}/test-answer` (grade, then decide) and `POST
/submissions/{id}/answers/{question_id}/decision` (re-run only the
decision)."""

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from aitana.api.routers import llm as llm_router
from aitana.db import AnsweredQuestion, Course, DecisionModel, Edition, Rubric, Submission, SubmissionStatus
from aitana.grading.models import Grade, GradeDecision, Question
from aitana.settings import Settings

from .factories import add, reload
from .test_decision import FakeDecisionModel

_SETTINGS = {"decision_provider": "openrouter", "decision_model": "microsoft/decision-1"}


async def _configure(
    client, monkeypatch, *, available: bool, fake: FakeDecisionModel | None = None, registered: bool = True
) -> None:
    """A default decision model in the registry (unless `registered=False`),
    its provider usable or not, and optionally the model it builds."""
    configured = Settings(**_SETTINGS)
    monkeypatch.setattr(llm_router, "get_settings", lambda: configured)
    if registered and not await client.db.scalar(select(DecisionModel.id).limit(1)):
        await add(client.db, DecisionModel(provider="openrouter", model="microsoft/decision-1", is_default=True))
    if available:
        monkeypatch.setenv("OPENROUTER_API_KEY", "fake")
    else:
        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    if fake is not None:
        monkeypatch.setattr("aitana.grading.llm.get_decision_model", lambda *a, **k: fake)


def _patch_llm(monkeypatch, grade: Grade) -> None:
    class _Agent:
        async def ainvoke(self, state):
            return {"structured_response": grade}

    monkeypatch.setattr("aitana.api.routers.rubrics.get_chat_model", lambda *a, **k: object())
    monkeypatch.setattr("aitana.grading.grading.create_agent", lambda **_: _Agent())


async def _rubric(db) -> Rubric:
    course = await add(db, Course(name="BDM", slug="bdm"))
    return await add(
        db,
        Rubric(
            slug="lab",
            title="Lab",
            course=course,
            questions=[Question(id="q1", title="Q1", question="What?", rubric="Says what.")],
        ),
    )


async def test_decision_model_registry(client, monkeypatch):
    await _configure(client, monkeypatch, available=True, registered=False)
    assert (await client.get("/llm/decision-models")).json() == []

    first = (await client.post("/llm/decision-models", json={"provider": "openrouter", "model": " a/decider "})).json()
    assert (first["provider"], first["model"], first["is_default"], first["available"]) == (
        "openrouter",
        "a/decider",
        True,
        True,
    ), "the first one becomes the default"
    second = (await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "b/decider"})).json()
    assert second["is_default"] is False
    dup = await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "b/decider"})
    assert dup.status_code == 409

    resp = await client.put(f"/llm/decision-models/{second['id']}/default")
    assert resp.json()["is_default"] is True
    listed = {m["model"]: m["is_default"] for m in (await client.get("/llm/decision-models")).json()}
    assert listed == {"a/decider": False, "b/decider": True}

    # The default can't go while others exist; the others can.
    assert (await client.delete(f"/llm/decision-models/{second['id']}")).status_code == 409
    assert (await client.delete(f"/llm/decision-models/{first['id']}")).status_code == 204
    assert (await client.delete(f"/llm/decision-models/{second['id']}")).status_code == 204
    assert (await client.delete(f"/llm/decision-models/{second['id']}")).status_code == 404


async def test_decision_model_is_flagged_unavailable(client, monkeypatch):
    await _configure(client, monkeypatch, available=False)
    [model] = (await client.get("/llm/decision-models")).json()
    assert model["available"] is False and "OPENROUTER_API_KEY" in model["unavailable_reason"]


async def test_seed_decision_models_from_env(client, monkeypatch):
    await _configure(client, monkeypatch, available=True, registered=False)
    await llm_router.seed_decision_models_from_env(client.db)
    await llm_router.seed_decision_models_from_env(client.db)  # only while the registry is empty
    [model] = (await client.get("/llm/decision-models")).json()
    assert (model["provider"], model["model"], model["is_default"]) == ("openrouter", "microsoft/decision-1", True)


async def test_grading_uses_the_named_decision_model_else_the_default(client, db, monkeypatch):
    await _configure(client, monkeypatch, available=True)
    built = []
    monkeypatch.setattr(
        "aitana.grading.llm.get_decision_model", lambda provider, model, **_: built.append((provider, model))
    )
    other = (
        await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "other/decider"})
    ).json()
    await llm_router.load_decision_setup(db)
    await llm_router.load_decision_setup(db, other["id"])
    assert built == [("openrouter", "microsoft/decision-1"), ("openrouter", "other/decider")]
    with pytest.raises(HTTPException) as exc:
        await llm_router.check_decision_model(db, 999999)
    assert exc.value.status_code == 404


async def test_unknown_decision_model_id_is_404(client, monkeypatch):
    await _configure(client, monkeypatch, available=True)
    rubric = await _rubric(client.db)
    resp = await client.post(
        f"/rubrics/{rubric.id}/test-answer?decision_model_id=999999", json={"question_id": "q1", "answer": "x"}
    )
    assert resp.status_code == 404


async def test_create_decision_model_validation(client, monkeypatch):
    await _configure(client, monkeypatch, available=False, registered=False)
    unknown = await client.post("/llm/decision-models", json={"provider": "typesafe", "model": "jev"})
    assert unknown.status_code == 422 and "Unknown decision provider" in unknown.json()["detail"]
    blank = await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "  "})
    assert blank.status_code == 422
    unavailable = await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "m"})
    assert unavailable.status_code == 422 and "OPENROUTER_API_KEY" in unavailable.json()["detail"]


async def test_decision_providers(client, monkeypatch):
    await _configure(client, monkeypatch, available=True, registered=False)
    providers = {p["name"]: p for p in (await client.get("/llm/decision-providers")).json()}
    assert providers["openrouter"]["available"] is True
    assert "google_genai" in providers


async def test_test_answer_level_comes_from_the_decision_model(client, monkeypatch):
    rubric = await _rubric(client.db)
    _patch_llm(monkeypatch, Grade(level="solid", feedback="Good, but no example."))
    fake = FakeDecisionModel(probabilities={"solid": 0.3, "almost_there": 0.7}, calls=[])
    await _configure(client, monkeypatch, available=True, fake=fake)

    resp = await client.post(f"/rubrics/{rubric.id}/test-answer", json={"question_id": "q1", "answer": "It is."})
    assert resp.status_code == 200
    body = resp.json()
    assert body["level"] == "almost_there"
    assert body["feedback"] == "Good, but no example."
    assert body["decision"]["llm_level"] == "solid"
    assert body["decision"]["probabilities"]["almost_there"] == 0.7
    [(state, _)] = fake.calls
    assert state["grader_feedback"] == "Good, but no example."


async def test_test_answer_without_a_decision_model_keeps_the_llm_level(client, monkeypatch):
    rubric = await _rubric(client.db)
    _patch_llm(monkeypatch, Grade(level="solid", feedback="Good."))
    await _configure(client, monkeypatch, available=False)

    resp = await client.post(f"/rubrics/{rubric.id}/test-answer", json={"question_id": "q1", "answer": "It is."})
    assert resp.status_code == 200
    body = resp.json()
    assert body["level"] == "solid"
    assert body["decision"]["error"].startswith("Decision model unavailable")


async def test_test_answer_blank_answer_has_no_decision(client, monkeypatch):
    rubric = await _rubric(client.db)
    _patch_llm(monkeypatch, Grade(level="solid", feedback="never used"))
    resp = await client.post(f"/rubrics/{rubric.id}/test-answer", json={"question_id": "q1", "answer": " "})
    assert resp.json()["level"] == "not_attempted" and resp.json()["decision"] is None


async def _graded_submission(db, **answer_fields) -> Submission:
    rubric = await _rubric(db)
    edition = await add(db, Edition(name="2026/27", slug="2026_27"))
    answer = AnsweredQuestion(
        question_id="q1",
        student_answer="It is.",
        grade=Grade(level="almost_there", feedback="Good, but no example."),
        decision=GradeDecision(provider="fake", model="m", llm_level="solid", choice="almost_there"),
    )
    for key, value in answer_fields.items():
        setattr(answer, key, value)
    return await add(
        db,
        Submission(
            rubric=rubric, edition=edition, file_object_key="k", status=SubmissionStatus.GRADED, answers=[answer]
        ),
    )


async def test_reevaluate_decision_reruns_only_the_decision(client, monkeypatch):
    submission = await _graded_submission(client.db)
    fake = FakeDecisionModel(probabilities={"solid": 0.8, "almost_there": 0.2}, calls=[])
    await _configure(client, monkeypatch, available=True, fake=fake)

    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 200
    [answer] = resp.json()["answers"]
    assert answer["grade"] == {"level": "solid", "feedback": "Good, but no example.", "teacher_feedback": None}
    assert answer["decision"]["choice"] == "solid"
    assert answer["decision"]["llm_level"] == "solid", "the LLM's level comes from the previous decision"
    [(state, _)] = fake.calls
    assert state["grader_feedback"] == "Good, but no example."

    fresh = await reload(client.db, Submission, submission.id)
    assert fresh.answers[0].grade.level == "solid"


async def test_reevaluate_decision_failure_changes_nothing(client, monkeypatch):
    submission = await _graded_submission(client.db)
    await _configure(client, monkeypatch, available=True, fake=FakeDecisionModel(fail="down", calls=[]))

    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 502 and "down" in resp.json()["detail"]
    fresh = await reload(client.db, Submission, submission.id)
    assert fresh.answers[0].grade.level == "almost_there"
    assert fresh.answers[0].decision.choice == "almost_there"


async def test_reevaluate_decision_refusals(client, monkeypatch):
    await _configure(client, monkeypatch, available=False)
    submission = await _graded_submission(client.db)
    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 422 and "decision model" in resp.json()["detail"]

    await _configure(
        client, monkeypatch, available=True, fake=FakeDecisionModel(probabilities={"solid": 1.0}, calls=[])
    )
    resp = await client.post(f"/submissions/{submission.id}/answers/nope/decision")
    assert resp.status_code == 404

    fresh = await reload(client.db, Submission, submission.id)
    fresh.status = SubmissionStatus.GRADING
    await client.db.commit()
    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 409


async def test_reevaluate_decision_needs_an_llm_grade_and_an_answer(client, monkeypatch):
    await _configure(
        client, monkeypatch, available=True, fake=FakeDecisionModel(probabilities={"solid": 1.0}, calls=[])
    )
    ungraded = await _graded_submission(client.db, grade=None, decision=None)
    resp = await client.post(f"/submissions/{ungraded.id}/answers/q1/decision")
    assert resp.status_code == 422 and "no LLM grade" in resp.json()["detail"]


async def test_decision_model_id_reaches_the_grading_task(client, monkeypatch):
    await _configure(client, monkeypatch, available=True)
    other = (
        await client.post("/llm/decision-models", json={"provider": "openrouter", "model": "other/decider"})
    ).json()
    submission = await _graded_submission(client.db)

    assert (await client.post(f"/submissions/{submission.id}/regrade")).status_code == 202
    assert (
        await client.post(f"/submissions/{submission.id}/regrade?decision_model_id={other['id']}")
    ).status_code == 202
    assert client.delayed_decision_model_ids == [None, other["id"]], "None = the default, resolved when the task runs"
    resp = await client.post(f"/submissions/{submission.id}/regrade?decision_model_id=999999")
    assert resp.status_code == 404
