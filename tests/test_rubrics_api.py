from aitana.db import Batch, BatchType, Course, Edition, Rubric
from aitana.grading.models import DEFAULT_GRADING_SCALE, Grade, Question

from .factories import add, make_submission

DEFAULT_SCALE_JSON = [level.model_dump() for level in DEFAULT_GRADING_SCALE]
PASS_FAIL_SCALE = [
    {"id": "fail", "description": "Did not meet the bar.", "score": 0},
    {"id": "pass", "description": "Met the bar.", "score": 1},
]


async def _make_course(client, name: str = "BDM") -> int:
    return (await client.post("/courses", json={"name": name})).json()["id"]


async def _make_rubric(client, course_id: int, *, edition_id: int | None = None) -> Rubric:
    db = client.db
    return await add(
        db,
        Rubric(
            slug="containers",
            title="Containers lab",
            course=await db.get(Course, course_id),
            edition=await db.get(Edition, edition_id) if edition_id is not None else None,
            questions=[
                Question(
                    id="answer1", title="Q1", question="What happened?", rubric="Rubric", expected_points=["a point"]
                )
            ],
        ),
    )


async def test_list_rubrics(client):
    course_id = await _make_course(client)
    await _make_rubric(client, course_id)
    resp = await client.get("/rubrics")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == 1
    assert body[0]["slug"] == "containers"
    assert len(body[0]["questions"]) == 1
    assert body[0]["format"] == "pdf_form"  # default, unchanged for existing PDF-based rubrics
    assert body[0]["grading_scale"] == DEFAULT_SCALE_JSON
    assert body[0]["course"]["name"] == "BDM"
    assert body[0]["edition"] is None


async def test_list_rubrics_filter_by_course(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    other_course_id = await _make_course(client, "ML")

    resp = await client.get("/rubrics", params={"course_id": course_id})
    assert [r["id"] for r in resp.json()] == [rubric.id]
    resp = await client.get("/rubrics", params={"course_id": other_course_id})
    assert resp.status_code == 200
    assert resp.json() == []


async def test_list_rubrics_filter_by_edition(client):
    course_id = await _make_course(client)
    edition_id = (await client.post("/editions", json={"name": "2026/27"})).json()["id"]
    with_edition = await _make_rubric(client, course_id, edition_id=edition_id)
    resp = await client.get("/rubrics", params={"edition_id": edition_id, "course_id": course_id})
    assert [r["id"] for r in resp.json()] == [with_edition.id]
    assert resp.json()[0]["edition"]["slug"] == "2026_27"


async def test_list_rubrics_filter_by_edition_with_no_match(client):
    course_id = await _make_course(client)
    await _make_rubric(client, course_id)
    other_edition_id = (await client.post("/editions", json={"name": "2026/27"})).json()["id"]

    resp = await client.get("/rubrics", params={"edition_id": other_edition_id})
    assert resp.status_code == 200
    assert resp.json() == []


async def test_get_rubric_not_found(client):
    resp = await client.get("/rubrics/999999999")
    assert resp.status_code == 404


async def test_get_rubric_by_id(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.get(f"/rubrics/{rubric.id}")
    assert resp.status_code == 200
    assert resp.json()["title"] == "Containers lab"


def _question_payload(**overrides) -> dict:
    payload = {"id": "answer1", "title": "Q1", "question": "What happened?", "rubric": "Rubric text"}
    payload.update(overrides)
    return payload


async def test_create_rubric_from_form_derives_slug_from_title(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={"title": "Kafka & Airflow", "course_id": course_id, "questions": [_question_payload()]},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["slug"] == "kafka_airflow"
    assert body["title"] == "Kafka & Airflow"
    assert len(body["questions"]) == 1
    assert body["course"]["name"] == "BDM"
    assert body["edition"] is None


async def test_create_rubric_from_form_with_explicit_slug(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={"title": "Spark", "slug": "spark-lab", "course_id": course_id, "questions": [_question_payload(id="a1")]},
    )
    assert resp.status_code == 201
    assert resp.json()["slug"] == "spark-lab"


async def test_create_rubric_requires_course(client):
    resp = await client.post(
        "/rubrics",
        json={"title": "Spark", "questions": [_question_payload(id="a1")]},
    )
    assert resp.status_code == 422  # course_id is a required field


async def test_create_rubric_unknown_course_404(client):
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Containers",
            "course_id": "999999999",
            "questions": [_question_payload(id="a1")],
        },
    )
    assert resp.status_code == 404


async def test_create_rubric_duplicate_slug_conflicts(client):
    course_id = await _make_course(client)
    await _make_rubric(client, course_id)
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Containers again",
            "slug": "containers",
            "course_id": course_id,
            "questions": [_question_payload(id="a1")],
        },
    )
    assert resp.status_code == 409


async def test_create_rubric_with_edition(client):
    course_id = await _make_course(client)
    edition_id = (await client.post("/editions", json={"name": "2026/27"})).json()["id"]
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Final exam",
            "course_id": course_id,
            "edition_id": edition_id,
            "questions": [_question_payload(id="a1")],
        },
    )
    assert resp.status_code == 201
    assert resp.json()["edition"]["name"] == "2026/27"


async def test_create_rubric_unknown_edition_404(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Final exam",
            "course_id": course_id,
            "edition_id": "999999999",
            "questions": [_question_payload(id="a1")],
        },
    )
    assert resp.status_code == 404


async def test_create_rubric_with_notebook_format(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Pandas lab",
            "course_id": course_id,
            "format": "notebook",
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 201
    assert resp.json()["format"] == "notebook"


async def test_create_rubric_with_custom_grading_scale(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Pass/fail lab",
            "course_id": course_id,
            "grading_scale": PASS_FAIL_SCALE,
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 201
    assert resp.json()["grading_scale"] == PASS_FAIL_SCALE


async def _post_scale(client, scale) -> object:
    courses = (await client.get("/courses")).json()
    course_id = courses[0]["id"] if courses else await _make_course(client)
    return await client.post(
        "/rubrics",
        json={"title": "Scaled", "course_id": course_id, "grading_scale": scale, "questions": [_question_payload()]},
    )


async def test_grading_scale_needs_exactly_one_zero_level(client):
    no_zero = [{"id": "ok", "description": "OK", "score": 1}, {"id": "great", "description": "Great", "score": 2}]
    resp = await _post_scale(client, no_zero)
    assert resp.status_code == 422
    assert "exactly one level with score 0" in resp.text

    two_zeros = [{"id": "blank", "description": "Blank", "score": 0}, {"id": "off", "description": "Off", "score": 0}]
    resp = await _post_scale(client, two_zeros)
    assert resp.status_code == 422
    assert "exactly one level with score 0" in resp.text


async def _post_weights(client, weights) -> object:
    courses = (await client.get("/courses")).json()
    course_id = courses[0]["id"] if courses else await _make_course(client)
    questions = [{**_question_payload(), "id": f"q{i}", "weight": w} for i, w in enumerate(weights)]
    return await client.post("/rubrics", json={"title": "Weighted", "course_id": course_id, "questions": questions})


async def test_question_weight_defaults_to_one(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics", json={"title": "Unweighted", "course_id": course_id, "questions": [_question_payload()]}
    )
    assert resp.status_code == 201
    assert resp.json()["questions"][0]["weight"] == 1


async def test_question_weights_accept_zero_but_not_all_zero_or_negative(client):
    resp = await _post_weights(client, [2.5, 0])
    assert resp.status_code == 201, resp.text
    assert [q["weight"] for q in resp.json()["questions"]] == [2.5, 0]

    resp = await _post_weights(client, [0, 0])
    assert resp.status_code == 422
    assert "weight above 0" in resp.text

    resp = await _post_weights(client, [1, -1])
    assert resp.status_code == 422


async def test_grading_scale_rejects_duplicate_ids(client):
    dupes = [{"id": "a", "description": "A", "score": 0}, {"id": "a", "description": "A again", "score": 1}]
    resp = await _post_scale(client, dupes)
    assert resp.status_code == 422
    assert "duplicate" in resp.text


async def test_grading_scale_allows_negative_scores(client):
    scale = [
        {"id": "wrong", "description": "Wrong", "score": -1},
        {"id": "blank", "description": "Blank", "score": 0},
        {"id": "right", "description": "Right", "score": 1},
    ]
    resp = await _post_scale(client, scale)
    assert resp.status_code == 201, resp.text
    assert resp.json()["grading_scale"] == scale


async def test_create_rubric_with_context(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={"title": "Lab", "course_id": course_id, "context": "Shared setup.", "questions": [_question_payload()]},
    )
    assert resp.status_code == 201
    assert resp.json()["context"] == "Shared setup."


async def test_create_rubric_with_general_feedback_instructions(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={"title": "Lab", "course_id": course_id, "questions": [_question_payload()]},
    )
    assert resp.status_code == 201
    assert resp.json()["general_feedback_instructions"] is None

    resp = await client.post(
        "/rubrics",
        json={
            "title": "Lab 2",
            "course_id": course_id,
            "general_feedback_instructions": "  One encouraging sentence.  ",
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 201
    assert resp.json()["general_feedback_instructions"] == "One encouraging sentence."


async def test_create_rubric_with_empty_grading_scale_422(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics",
        json={
            "title": "Broken",
            "course_id": course_id,
            "grading_scale": [],
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 422


YAML_RUBRIC = b"""\
title: Containers lab
questions:
  - id: answer1
    title: Docker network isolation
    question: |
      Explain why containers on different networks can't resolve each other.
    rubric: |
      A good answer explains that DNS-based name resolution is scoped to a
      single Docker network.
    expected_points:
      - mentions DNS is scoped per network
  - id: answer2
    field: answer2b
    title: Bind mounts vs volumes
    question: When would you choose a bind mount over a named volume?
    rubric: Explain the tradeoff.
"""


async def test_upload_rubric_yaml(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["slug"] == "containers"
    assert body["title"] == "Containers lab"
    assert len(body["questions"]) == 2
    assert body["questions"][1]["field"] == "answer2b"
    assert body["questions"][0]["question"].startswith("Explain why")


async def test_upload_rubric_yaml_slug_override(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"slug": "custom-slug", "course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["slug"] == "custom-slug"


async def test_upload_rubric_yaml_duplicate_slug_conflicts(client):
    course_id = await _make_course(client)
    await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 409


async def test_upload_rubric_yaml_missing_questions_key(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("bad.yaml", b"not_questions: []", "application/x-yaml")},
    )
    assert resp.status_code == 422


async def test_upload_rubric_yaml_malformed(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("bad.yaml", b"questions: [this is not: valid: yaml", "application/x-yaml")},
    )
    assert resp.status_code == 422


async def test_upload_rubric_yaml_without_course_422(client):
    resp = await client.post(
        "/rubrics/upload",
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 422


async def test_upload_rubric_yaml_with_course_slug_key(client):
    await client.post("/courses", json={"name": "BDM"})  # slug: bdm
    yaml_with_course = YAML_RUBRIC + b"course_slug: bdm\n"
    resp = await client.post(
        "/rubrics/upload",
        files={"yaml_file": ("containers_questions.yaml", yaml_with_course, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["course"]["name"] == "BDM"


async def test_upload_rubric_yaml_unknown_course_slug_404(client):
    resp = await client.post(
        "/rubrics/upload",
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC + b"course_slug: nope\n", "application/x-yaml")},
    )
    assert resp.status_code == 404


async def test_upload_rubric_yaml_defaults_to_pdf_format(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["format"] == "pdf_form"


async def test_upload_rubric_yaml_with_format_form_field(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id, "format": "notebook"},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["format"] == "notebook"


async def test_upload_rubric_yaml_with_format_key(client):
    course_id = await _make_course(client)
    yaml_with_format = YAML_RUBRIC + b"format: notebook\n"
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_format, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["format"] == "notebook"


async def test_upload_rubric_yaml_form_field_overrides_format_key(client):
    course_id = await _make_course(client)
    yaml_with_format = YAML_RUBRIC + b"format: notebook\n"
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id, "format": "pdf_form"},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_format, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["format"] == "pdf_form"


async def test_upload_rubric_yaml_invalid_format_key_422(client):
    course_id = await _make_course(client)
    yaml_with_bad_format = YAML_RUBRIC + b"format: carrier_pigeon\n"
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_bad_format, "application/x-yaml")},
    )
    assert resp.status_code == 422


async def test_upload_rubric_yaml_defaults_to_default_grading_scale(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["grading_scale"] == DEFAULT_SCALE_JSON


async def test_upload_rubric_yaml_with_grading_scale_key(client):
    course_id = await _make_course(client)
    yaml_with_scale = YAML_RUBRIC + (
        b"grading_scale:\n"
        b"  - {id: fail, description: Did not meet the bar., score: 0}\n"
        b"  - {id: pass, description: Met the bar., score: 1}\n"
    )
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_scale, "application/x-yaml")},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["grading_scale"] == PASS_FAIL_SCALE


async def test_upload_rubric_yaml_empty_grading_scale_key_422(client):
    course_id = await _make_course(client)
    yaml_with_empty_scale = YAML_RUBRIC + b"grading_scale: []\n"
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_empty_scale, "application/x-yaml")},
    )
    assert resp.status_code == 422


async def test_upload_rubric_yaml_unquoted_numeric_edition_slug_422(client):
    """A real YAML footgun: an unquoted `2026_27` parses as the integer
    202627 (YAML 1.1 treats `_` as a digit separator in numbers), not the
    string "2026_27" -- exactly the shape a global edition's slug takes.
    This must 422 with a clear message, not a baffling "not found" 404."""
    course_id = await _make_course(client)
    yaml_with_edition = YAML_RUBRIC + b"course_slug: bdm\nedition_slug: 2026_27\n"
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_edition, "application/x-yaml")},
    )
    assert resp.status_code == 422
    assert "quote" in resp.json()["detail"].lower()


async def test_upload_rubric_yaml_with_edition_slug_key(client):
    await _make_course(client)
    await client.post("/editions", json={"name": "2026/27"})  # slug: 2026_27
    # Quoted deliberately: an unquoted `2026_27` is parsed by YAML as the
    # integer 202627 (underscore-as-digit-separator), not a string -- see
    # _require_yaml_string's docstring in api/routers/rubrics.py.
    yaml_with_edition = YAML_RUBRIC + b'course_slug: bdm\nedition_slug: "2026_27"\n'
    resp = await client.post(
        "/rubrics/upload",
        files={"yaml_file": ("containers_questions.yaml", yaml_with_edition, "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["edition"]["name"] == "2026/27"


# ---- POST /rubrics/{id}/test-answer ----
# Interactive "try this rubric" endpoint: grades one free-typed answer
# against a single question, synchronously, with no Submission/MinIO/Celery
# involved. Same fake `create_agent` shape as tests/test_grading.py -- the
# fake ignores the model/tools/response_format it's called with and just
# returns a preset Grade as the agent's structured_response.


class _FakeChatModel:
    """Stands in for get_chat_model()'s return value. grade_answer() always
    routes through create_agent (patched below) rather than calling any
    method on this directly, so it only needs to be a distinguishable
    placeholder object."""


def _patch_chat_model(monkeypatch, grade: Grade) -> None:
    monkeypatch.setattr("aitana.api.routers.rubrics.get_chat_model", lambda provider, model, **kwargs: _FakeChatModel())

    class _FakeCompiledAgent:
        async def ainvoke(self, state):
            return {"structured_response": grade}

    def _fake_create_agent(*, model, tools, response_format):
        return _FakeCompiledAgent()

    monkeypatch.setattr("aitana.grading.grading.create_agent", _fake_create_agent)


async def test_test_rubric_answer_returns_grade(client, monkeypatch):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    _patch_chat_model(monkeypatch, Grade(level="solid", feedback="Great, covers everything."))

    resp = await client.post(
        f"/rubrics/{rubric.id}/test-answer",
        json={"question_id": "answer1", "answer": "Because of DNS scoping within a Docker network."},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["level"] == "solid"
    assert body["feedback"] == "Great, covers everything."


async def test_test_rubric_answer_blank_answer_short_circuits_without_llm_call(client, monkeypatch):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    # If grade_answer actually called the LLM for a blank answer, this
    # fake would return "solid" -- asserting "not_attempted" proves the
    # short-circuit ran instead.
    _patch_chat_model(monkeypatch, Grade(level="solid", feedback="should never be returned"))

    resp = await client.post(
        f"/rubrics/{rubric.id}/test-answer",
        json={"question_id": "answer1", "answer": "   "},
    )
    assert resp.status_code == 200
    assert resp.json()["level"] == "not_attempted"


async def test_test_rubric_answer_rubric_not_found(client, monkeypatch):
    _patch_chat_model(monkeypatch, Grade(level="solid", feedback="x"))
    resp = await client.post(
        "/rubrics/999999999/test-answer",
        json={"question_id": "answer1", "answer": "x"},
    )
    assert resp.status_code == 404


async def test_test_rubric_answer_unknown_question_id(client, monkeypatch):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    _patch_chat_model(monkeypatch, Grade(level="solid", feedback="x"))

    resp = await client.post(
        f"/rubrics/{rubric.id}/test-answer",
        json={"question_id": "does-not-exist", "answer": "x"},
    )
    assert resp.status_code == 404


# ---- PUT /rubrics/{id} (manual edit) ----


async def test_upload_rubric_yaml_with_context_key(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={
            "yaml_file": (
                "containers_questions.yaml",
                YAML_RUBRIC + b"context: |\n  Shared setup.\n",
                "application/x-yaml",
            )
        },
    )
    assert resp.status_code == 201
    assert resp.json()["context"] == "Shared setup.\n"


async def test_upload_rubric_yaml_with_general_feedback_instructions_key(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={
            "yaml_file": (
                "containers_questions.yaml",
                YAML_RUBRIC + b"general_feedback_instructions: Two sentences, strongest point first.\n",
                "application/x-yaml",
            )
        },
    )
    assert resp.status_code == 201
    assert resp.json()["general_feedback_instructions"] == "Two sentences, strongest point first."


async def test_upload_rubric_yaml_non_string_context_422(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={
            "yaml_file": ("containers_questions.yaml", YAML_RUBRIC + b"context:\n  - a list\n", "application/x-yaml")
        },
    )
    assert resp.status_code == 422


async def test_update_rubric_sets_and_clears_context(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    body = {"title": "Lab", "slug": rubric.slug, "course_id": course_id, "questions": [_question_payload()]}

    resp = await client.put(f"/rubrics/{rubric.id}", json={**body, "context": "Shared setup."})
    assert resp.status_code == 200
    assert resp.json()["context"] == "Shared setup."

    resp = await client.put(f"/rubrics/{rubric.id}", json=body)
    assert resp.status_code == 200
    assert resp.json()["context"] is None


async def test_update_rubric_manual_edit(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)

    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={
            "title": "Containers lab v2",
            "slug": "containers",
            "course_id": course_id,
            "questions": [_question_payload(id="a1", title="New Q1")],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["title"] == "Containers lab v2"
    assert body["slug"] == "containers"
    assert len(body["questions"]) == 1
    assert body["questions"][0]["title"] == "New Q1"


async def test_update_rubric_not_found(client):
    course_id = await _make_course(client)
    resp = await client.put(
        "/rubrics/999999999",
        json={"title": "X", "course_id": course_id, "questions": [_question_payload()]},
    )
    assert resp.status_code == 404


async def test_update_rubric_unknown_course_404(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={"title": "X", "course_id": "999999999", "questions": [_question_payload()]},
    )
    assert resp.status_code == 404


async def test_update_rubric_unchanged_slug_is_not_a_conflict(client):
    """Saving a rubric back with its own current slug must not 409 against
    itself -- only creation, and edits that collide with a *different*
    rubric's slug, are conflicts."""
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={
            "title": "Containers lab renamed",
            "slug": "containers",
            "course_id": course_id,
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["slug"] == "containers"


async def test_update_rubric_slug_conflicts_with_different_rubric(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    await client.post(
        "/rubrics",
        json={"title": "Spark", "slug": "spark-lab", "course_id": course_id, "questions": [_question_payload(id="a1")]},
    )
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={"title": "Containers", "slug": "spark-lab", "course_id": course_id, "questions": [_question_payload()]},
    )
    assert resp.status_code == 409


async def test_update_rubric_with_empty_grading_scale_422(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={
            "title": "Containers",
            "course_id": course_id,
            "grading_scale": [],
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 422


async def test_update_rubric_format_change_blocked_with_submissions(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    await make_submission(client.db, rubric=rubric)
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={"title": "Containers", "course_id": course_id, "format": "notebook", "questions": [_question_payload()]},
    )
    assert resp.status_code == 409
    assert "submissions already exist" in resp.json()["detail"]

    # Same format: editing everything else is still fine.
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={"title": "Renamed", "course_id": course_id, "questions": [_question_payload()]},
    )
    assert resp.status_code == 200
    assert resp.json()["title"] == "Renamed"


async def test_update_rubric_format_change_allowed_without_submissions(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}",
        json={
            "title": "Containers",
            "course_id": course_id,
            "format": "notebook",
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["format"] == "notebook"


# ---- PUT /rubrics/{id}/upload (upload updated version) ----


async def test_update_rubric_yaml_replaces_content(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)

    updated_yaml = b"""\
title: Containers lab (updated)
questions:
  - id: answer1
    title: Updated question
    question: What changed?
    rubric: Explain the change.
"""
    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("whatever_name.yaml", updated_yaml, "application/x-yaml")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["title"] == "Containers lab (updated)"
    assert body["slug"] == "containers"  # kept, not re-derived from the new filename
    assert len(body["questions"]) == 1
    assert body["questions"][0]["title"] == "Updated question"


async def test_update_rubric_yaml_not_found(client):
    course_id = await _make_course(client)
    resp = await client.put(
        "/rubrics/999999999/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 404


async def test_update_rubric_yaml_with_slug_override(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        data={"slug": "containers-v2", "course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 200
    assert resp.json()["slug"] == "containers-v2"


async def test_update_rubric_yaml_slug_conflicts_with_different_rubric(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    await client.post(
        "/rubrics",
        json={"title": "Spark", "slug": "spark-lab", "course_id": course_id, "questions": [_question_payload(id="a1")]},
    )
    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        data={"slug": "spark-lab", "course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 409


async def test_update_rubric_yaml_ignores_course_slug_key(client):
    """A rubric's course isn't editable via the "upload updated version"
    flow at all -- a `course_slug:` key in the re-uploaded file must be
    ignored, not silently move the rubric to a different course, even when
    that course exists. Only the `course_id` form field (which the frontend
    pins to the rubric's current course) can set it."""
    course_id = await _make_course(client, "BDM")
    other_course_id = await _make_course(client, "Other course")
    rubric = await _make_rubric(client, course_id)
    yaml_with_other_course = YAML_RUBRIC + b"course_slug: other_course\n"

    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_other_course, "application/x-yaml")},
    )
    assert resp.status_code == 200
    assert resp.json()["course"]["id"] == course_id
    assert resp.json()["course"]["id"] != other_course_id


async def test_update_rubric_yaml_ignores_edition_slug_key(client):
    """Same as course_slug above, but for edition: re-uploading a YAML file
    that happens to carry an `edition_slug:` key must not attach an edition
    to a rubric that doesn't have one."""
    course_id = await _make_course(client)
    await client.post("/editions", json={"name": "2026/27"})  # slug: 2026_27
    rubric = await _make_rubric(client, course_id)
    assert rubric.edition is None
    yaml_with_edition = YAML_RUBRIC + b'edition_slug: "2026_27"\n'

    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("containers_questions.yaml", yaml_with_edition, "application/x-yaml")},
    )
    assert resp.status_code == 200
    assert resp.json()["edition"] is None


async def test_update_rubric_yaml_keeps_course_and_edition_by_default(client):
    """Without `course_id`/`edition_id` form fields, an edit keeps the
    rubric's current course and edition (a `course_slug:` key can't move it,
    see above)."""
    course_id = await _make_course(client)
    edition_id = (await client.post("/editions", json={"name": "2026/27"})).json()["id"]
    rubric = await _make_rubric(client, course_id, edition_id=edition_id)
    resp = await client.put(
        f"/rubrics/{rubric.id}/upload",
        files={"yaml_file": ("containers_questions.yaml", YAML_RUBRIC, "application/x-yaml")},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["course"]["id"] == course_id
    assert resp.json()["edition"]["id"] == edition_id


# ---- DELETE /rubrics/{id} ----


async def test_delete_rubric(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    resp = await client.delete(f"/rubrics/{rubric.id}")
    assert resp.status_code == 204

    resp = await client.get(f"/rubrics/{rubric.id}")
    assert resp.status_code == 404


async def test_delete_rubric_not_found(client):
    resp = await client.delete("/rubrics/999999999")
    assert resp.status_code == 404


async def test_delete_rubric_blocked_by_submissions(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    await make_submission(client.db, rubric=rubric)
    resp = await client.delete(f"/rubrics/{rubric.id}")
    assert resp.status_code == 409
    assert "submissions" in resp.json()["detail"]


async def test_delete_rubric_blocked_by_batches(client):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)
    edition = await add(client.db, Edition(name="2026/27", slug="2026_27"))
    await add(client.db, Batch(rubric=rubric, edition=edition, type=BatchType.MOODLE))
    resp = await client.delete(f"/rubrics/{rubric.id}")
    assert resp.status_code == 409
    assert "batches" in resp.json()["detail"]


async def test_test_rubric_answer_llm_failure_returns_502(client, monkeypatch):
    course_id = await _make_course(client)
    rubric = await _make_rubric(client, course_id)

    def _broken_get_chat_model(provider, model, **kwargs):
        raise RuntimeError("OPENROUTER_API_KEY is not set")

    monkeypatch.setattr("aitana.api.routers.rubrics.get_chat_model", _broken_get_chat_model)

    resp = await client.post(
        f"/rubrics/{rubric.id}/test-answer",
        json={"question_id": "answer1", "answer": "some answer"},
    )
    assert resp.status_code == 502


async def test_rubric_submission_counts(client):
    db = client.db
    course = await add(db, Course(name="BDM", slug="bdm"))
    edition = await add(db, Edition(name="2026/27", slug="2026_27"))
    used = await add(db, Rubric(slug="used", title="Used", course=course, questions=[]))
    await add(db, Rubric(slug="unused", title="Unused", course=course, questions=[]))
    for _ in range(2):
        await make_submission(db, rubric=used, edition=edition)

    resp = await client.get("/rubrics/submission-counts")
    assert resp.status_code == 200
    assert resp.json() == {str(used.id): 2}


async def test_create_rubric_rejects_output_and_image_toggles_for_pdf(client):
    course_id = await _make_course(client)
    question = {"id": "answer1", "title": "Q1", "question": "Plot it", "rubric": "R", "include_images": True}

    resp = await client.post("/rubrics", json={"title": "Plots", "course_id": course_id, "questions": [question]})
    assert resp.status_code == 422
    assert "include_images" in resp.text

    resp = await client.post(
        "/rubrics",
        json={
            "title": "Plots",
            "course_id": course_id,
            "format": "notebook",
            "questions": [{**question, "include_outputs": True}],
        },
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["questions"][0]["include_outputs"] is True


async def test_rubric_feedback_flags_default_true_and_roundtrip(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics", json={"title": "Lab", "course_id": course_id, "questions": [_question_payload()]}
    )
    assert resp.status_code == 201
    assert resp.json()["question_feedback"] is True and resp.json()["general_feedback"] is True

    resp = await client.post(
        "/rubrics",
        json={
            "title": "Exam",
            "course_id": course_id,
            "question_feedback": False,
            "general_feedback": False,
            "questions": [_question_payload()],
        },
    )
    assert resp.status_code == 201
    assert resp.json()["question_feedback"] is False and resp.json()["general_feedback"] is False


async def test_upload_rubric_yaml_feedback_flags(client):
    course_id = await _make_course(client)
    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("exam_questions.yaml", YAML_RUBRIC + b"question_feedback: false\n", "application/x-yaml")},
    )
    assert resp.status_code == 201
    assert resp.json()["question_feedback"] is False and resp.json()["general_feedback"] is True

    resp = await client.post(
        "/rubrics/upload",
        data={"course_id": course_id},
        files={"yaml_file": ("bad_questions.yaml", YAML_RUBRIC + b"general_feedback: nope\n", "application/x-yaml")},
    )
    assert resp.status_code == 422
    assert "general_feedback" in resp.text
