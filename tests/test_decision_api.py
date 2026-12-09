"""The decision step, API side: `GET /llm/decision-model`, `POST
/rubrics/{id}/test-answer` (grade, then decide) and `POST
/submissions/{id}/answers/{question_id}/decision` (re-run only the
decision)."""

from aitana.api.routers import llm as llm_router
from aitana.db import AnsweredQuestion, Course, Edition, Rubric, Submission, SubmissionStatus
from aitana.grading.models import Grade, GradeDecision, Question
from aitana.settings import Settings

from .factories import add, reload
from .test_decision import FakeDecisionModel

_SETTINGS = {"decision_provider": "openrouter", "decision_model": "microsoft/decision-1"}


def _configure(monkeypatch, *, available: bool, fake: FakeDecisionModel | None = None) -> None:
    configured = Settings(**_SETTINGS)
    # The decision model is resolved in the llm router (saved choice, else
    # these settings) for every endpoint that uses it.
    monkeypatch.setattr(llm_router, "get_settings", lambda: configured)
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


async def test_decision_model_status(client, monkeypatch):
    _configure(monkeypatch, available=False)
    body = (await client.get("/llm/decision-model")).json()
    assert body["available"] is False and "OPENROUTER_API_KEY" in body["unavailable_reason"]
    _configure(monkeypatch, available=True)
    body = (await client.get("/llm/decision-model")).json()
    assert body == {
        "provider": "openrouter",
        "model": "microsoft/decision-1",
        "source": "environment",
        "available": True,
        "unavailable_reason": None,
        "environment_provider": "openrouter",
        "environment_model": "microsoft/decision-1",
    }


async def test_saved_decision_model_overrides_the_environment(client, monkeypatch):
    _configure(monkeypatch, available=True)
    resp = await client.put("/llm/decision-model", json={"provider": "openrouter", "model": " other/decider "})
    assert resp.status_code == 200
    body = resp.json()
    assert (body["provider"], body["model"], body["source"], body["available"]) == (
        "openrouter",
        "other/decider",
        "saved",
        True,
    )
    assert body["environment_model"] == "microsoft/decision-1"
    # Saving again updates the one row instead of adding another.
    await client.put("/llm/decision-model", json={"provider": "openrouter", "model": "third/decider"})
    assert (await client.get("/llm/decision-model")).json()["model"] == "third/decider"

    body = (await client.delete("/llm/decision-model")).json()
    assert (body["model"], body["source"]) == ("microsoft/decision-1", "environment")


async def test_saved_decision_model_is_what_grading_uses(client, db, monkeypatch):
    _configure(monkeypatch, available=True)
    built = []
    monkeypatch.setattr(
        "aitana.grading.llm.get_decision_model", lambda provider, model, **_: built.append((provider, model))
    )
    await client.put("/llm/decision-model", json={"provider": "openrouter", "model": "saved/decider"})
    await llm_router.load_decision_setup(db)
    assert built == [("openrouter", "saved/decider")]


async def test_set_decision_model_validation(client, monkeypatch):
    _configure(monkeypatch, available=False)
    unknown = await client.put("/llm/decision-model", json={"provider": "typesafe", "model": "jev"})
    assert unknown.status_code == 422 and "Unknown decision provider" in unknown.json()["detail"]
    blank = await client.put("/llm/decision-model", json={"provider": "openrouter", "model": "  "})
    assert blank.status_code == 422
    unavailable = await client.put("/llm/decision-model", json={"provider": "openrouter", "model": "m"})
    assert unavailable.status_code == 422 and "OPENROUTER_API_KEY" in unavailable.json()["detail"]


async def test_decision_providers(client, monkeypatch):
    _configure(monkeypatch, available=True)
    providers = {p["name"]: p for p in (await client.get("/llm/decision-providers")).json()}
    assert providers["openrouter"]["available"] is True
    assert "google_genai" in providers


async def test_test_answer_level_comes_from_the_decision_model(client, monkeypatch):
    rubric = await _rubric(client.db)
    _patch_llm(monkeypatch, Grade(level="solid", feedback="Good, but no example."))
    fake = FakeDecisionModel(probabilities={"solid": 0.3, "almost_there": 0.7}, calls=[])
    _configure(monkeypatch, available=True, fake=fake)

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
    _configure(monkeypatch, available=False)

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
    _configure(monkeypatch, available=True, fake=fake)

    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 200
    [answer] = resp.json()["answers"]
    assert answer["grade"] == {"level": "solid", "feedback": "Good, but no example."}
    assert answer["decision"]["choice"] == "solid"
    assert answer["decision"]["llm_level"] == "solid", "the LLM's level comes from the previous decision"
    [(state, _)] = fake.calls
    assert state["grader_feedback"] == "Good, but no example."

    fresh = await reload(client.db, Submission, submission.id)
    assert fresh.answers[0].grade.level == "solid"


async def test_reevaluate_decision_failure_changes_nothing(client, monkeypatch):
    submission = await _graded_submission(client.db)
    _configure(monkeypatch, available=True, fake=FakeDecisionModel(fail="down", calls=[]))

    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 502 and "down" in resp.json()["detail"]
    fresh = await reload(client.db, Submission, submission.id)
    assert fresh.answers[0].grade.level == "almost_there"
    assert fresh.answers[0].decision.choice == "almost_there"


async def test_reevaluate_decision_refusals(client, monkeypatch):
    _configure(monkeypatch, available=False)
    submission = await _graded_submission(client.db)
    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 422 and "decision model" in resp.json()["detail"]

    _configure(monkeypatch, available=True, fake=FakeDecisionModel(probabilities={"solid": 1.0}, calls=[]))
    resp = await client.post(f"/submissions/{submission.id}/answers/nope/decision")
    assert resp.status_code == 404

    fresh = await reload(client.db, Submission, submission.id)
    fresh.status = SubmissionStatus.GRADING
    await client.db.commit()
    resp = await client.post(f"/submissions/{submission.id}/answers/q1/decision")
    assert resp.status_code == 409


async def test_reevaluate_decision_needs_an_llm_grade_and_an_answer(client, monkeypatch):
    _configure(monkeypatch, available=True, fake=FakeDecisionModel(probabilities={"solid": 1.0}, calls=[]))
    ungraded = await _graded_submission(client.db, grade=None, decision=None)
    resp = await client.post(f"/submissions/{ungraded.id}/answers/q1/decision")
    assert resp.status_code == 422 and "no LLM grade" in resp.json()["detail"]
