"""grading/decision_openrouter.py against a mocked HTTP transport -- the
request JSON sent to OpenRouter's Decisions API and the response mapping."""

import json

import httpx
import pytest
from langchain_core.decisions import Box, Choice, Noul, NoulCriteria, Score
from langchain_core.exceptions import (
    ModelAPIError,
    ModelAuthenticationError,
    ModelRateLimitError,
    ModelRefusalError,
)

from aitana.grading.decision_openrouter import OpenRouterDecisionModel, to_openrouter_state

CHOICE = Choice(instructions="Which level?", criteria={"low": "Bad.", "high": "Good.", "other": None})


def _model(handler, **fields) -> tuple[OpenRouterDecisionModel, list[httpx.Request]]:
    requests: list[httpx.Request] = []

    def _handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return handler(request)

    model = OpenRouterDecisionModel(
        model="microsoft/decision-1",
        transport=httpx.MockTransport(_handle),
        sync_transport=httpx.MockTransport(_handle),
        **{"api_key": "sk-test", **fields},
    )
    return model, requests


def _ok(answers: dict, **extra) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "id": "gen-dec-1",
            "model": "microsoft/decision-1",
            "provider": "Microsoft",
            "answers": answers,
            "usage": {"input_tokens": 475, "output_tokens": 0, "cost": 0.00002},
            **extra,
        },
    )


async def test_choice_request_and_response():
    model, requests = _model(
        lambda _: _ok(
            {
                "level": {
                    "type": "choice",
                    "choice": "high",
                    "probabilities": {"low": 0.1, "high": 0.9},
                    "confidence": 0.8,
                }
            }
        )
    )
    response = await model.ainvoke({"state": "The answer.", "questions": {"level": CHOICE}})

    [request] = requests
    assert str(request.url) == "https://openrouter.ai/api/alpha/decisions"
    assert request.headers["Authorization"] == "Bearer sk-test"
    assert json.loads(request.content) == {
        "model": "microsoft/decision-1",
        "state": "The answer.",
        "questions": {
            "level": {
                "type": "choice",
                "instructions": "Which level?",
                "criteria": {"low": "Bad.", "high": "Good.", "other": None},
            }
        },
    }
    answer = response.choices["level"]
    assert answer.choice == "high"
    assert answer.probabilities == {"low": 0.1, "high": 0.9, "other": 0.0}
    assert answer.confidence == 0.8
    assert response.request_id == "gen-dec-1"
    assert response.usage["input_tokens"] == 475
    assert response.cost == 0.00002


def test_sync_invoke_and_score_noul_mapping():
    score = Score(instructions="How urgent?", criteria=["low", "mid", "high"])
    noul = Noul(instructions="Is it spam?", criteria=NoulCriteria(true="Ads."))
    model, requests = _model(
        lambda _: _ok(
            {
                "urgency": {"type": "score", "score": 1.89, "probabilities": {"0": 0, "1": 0.11, "2": 0.89}},
                "spam": {"type": "noul", "noul": 0.2},
            }
        )
    )
    response = model.invoke({"state": {"text": "hi"}, "questions": {"urgency": score, "spam": noul}})

    sent = json.loads(requests[0].content)
    assert sent["state"] == {"text": "hi"}
    assert sent["questions"]["urgency"] == {
        "type": "score",
        "instructions": "How urgent?",
        "criteria": ["low", "mid", "high"],
    }
    assert sent["questions"]["spam"] == {"type": "noul", "instructions": "Is it spam?", "criteria": {"true": "Ads."}}
    assert response.scores["urgency"].probabilities == {0: 0.0, 1: 0.11, 2: 0.89}
    assert response.scores["urgency"].legend == {0: "low", 1: "mid", 2: "high"}
    assert response.nouls["spam"].noul == 0.2


async def test_refusal_and_missing_answers_fail_closed():
    model, _ = _model(lambda _: _ok({"level": {"type": "refusal"}}))
    with pytest.raises(ModelRefusalError):
        await model.ainvoke({"state": "x", "questions": {"level": CHOICE}})
    model, _ = _model(lambda _: _ok({}))
    with pytest.raises(ModelRefusalError):
        await model.ainvoke({"state": "x", "questions": {"level": CHOICE}})


@pytest.mark.parametrize(
    ("status", "error"),
    [(401, ModelAuthenticationError), (429, ModelRateLimitError), (502, ModelAPIError)],
)
async def test_http_errors_map_to_langchain_errors(status, error):
    model, _ = _model(lambda _: httpx.Response(status, json={"error": {"code": status, "message": "nope"}}))
    with pytest.raises(error, match="nope"):
        await model.ainvoke({"state": "x", "questions": {"level": CHOICE}})


async def test_missing_api_key_is_an_authentication_error():
    model, requests = _model(lambda _: _ok({}), api_key="")
    with pytest.raises(ModelAuthenticationError):
        await model.ainvoke({"state": "x", "questions": {"level": CHOICE}})
    assert requests == []


def test_box_questions_are_rejected():
    model, _ = _model(lambda _: _ok({}))
    with pytest.raises(ValueError, match="Box"):
        model.invoke({"state": "x", "questions": {"where": Box(instructions="Find it")}})


def test_images_become_native_image_parts_in_place():
    state = {"answer": "see plot", "figures": [{"type": "image", "base64": "QUJD", "mime_type": "image/jpeg"}]}
    parts = to_openrouter_state(state)
    assert isinstance(parts, list)
    images = [p for p in parts if isinstance(p, dict)]
    assert images == [{"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,QUJD"}}]
    text = "".join(p if isinstance(p, str) else "<IMG>" for p in parts)
    assert json.loads(text.replace("<IMG>", '"IMG"')) == {"answer": "see plot", "figures": ["IMG"]}


def test_remote_image_urls_are_rejected():
    with pytest.raises(ValueError, match="base64"):
        to_openrouter_state({"figure": {"type": "image", "url": "https://example.com/x.png"}})
