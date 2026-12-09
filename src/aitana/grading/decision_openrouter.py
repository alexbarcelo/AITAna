"""`BaseDecisionModel` for OpenRouter's Decisions API.

LangChain's `langchain_core.decisions` defines the decision-model interface
(typed questions in, a probability per option out), but `langchain-openrouter`
ships no implementation of it -- only `ChatOpenRouter`. This is that missing
piece, kept small: one HTTP call per request against
`POST {base_url}/alpha/decisions` (alpha API: see AGENTS.md's "Decision-model
double check"), mapping LangChain's question/answer types to and from
OpenRouter's JSON.

Wire format (OpenRouter docs, "Decisions API" + its schema page):

- request: `{model, state, questions: {key: {type, instructions, criteria}}}`.
  `state` is a string, an object, or an array whose text items are *plain
  strings* and whose images are `{"type": "image_url", "image_url": {"url":
  "data:<mime>;base64,..."}}` parts.
- response: `{id, model, provider, answers: {key: {type, ...}}, usage:
  {input_tokens, output_tokens, cost?, ...}}`. A question the provider won't
  answer comes back as `{"type": "refusal"}` (no reason field).
- errors: `{"error": {"code", "message"}}` with the HTTP status.

State handling mirrors `langchain-google-genai`'s classifier: a string is
sent as is; anything else is serialized to JSON text, with LangChain standard
`image` blocks found anywhere in it cut out and sent as native image parts
at the position they appeared. Only base64 images are supported (no URLs --
students' figures are always inline data here).
"""

from __future__ import annotations

import json
import re
import uuid
from collections.abc import Mapping, Sequence
from typing import Any

import httpx
from langchain_core.decisions import (
    BaseDecisionModel,
    Box,
    Choice,
    ClassifierResponse,
    Noul,
    Question,
    State,
)
from langchain_core.exceptions import (
    ModelAPIError,
    ModelAuthenticationError,
    ModelConnectionError,
    ModelError,
    ModelInvalidRequestError,
    ModelNotFoundError,
    ModelPermissionDeniedError,
    ModelRateLimitError,
    ModelRefusalError,
    ModelTimeoutError,
)
from langchain_core.messages import BaseMessage, convert_to_openai_messages
from langchain_core.utils import secret_from_env
from pydantic import ConfigDict, Field, SecretStr

DEFAULT_BASE_URL = "https://openrouter.ai/api"


class OpenRouterClassifierResponse(ClassifierResponse):
    """`ClassifierResponse` plus OpenRouter's reported `usage.cost` (credits,
    i.e. USD), which LangChain's `UsageMetadata` has no field for."""

    cost: float | None = None


_STATUS_ERRORS: dict[int, type[ModelError]] = {
    400: ModelInvalidRequestError,
    401: ModelAuthenticationError,
    403: ModelPermissionDeniedError,
    404: ModelNotFoundError,
    413: ModelInvalidRequestError,
    422: ModelInvalidRequestError,
    429: ModelRateLimitError,
}


class OpenRouterDecisionModel(BaseDecisionModel):
    """A decision ("System One") model served by OpenRouter, e.g.
    `microsoft/decision-1` -- list them with `GET
    /api/v1/models?output_modalities=decisions`."""

    model_config = ConfigDict(arbitrary_types_allowed=True, populate_by_name=True)

    model: str = Field(min_length=1)
    api_key: SecretStr = Field(default_factory=secret_from_env("OPENROUTER_API_KEY", default=""))
    base_url: str = DEFAULT_BASE_URL
    timeout: float = Field(default=60.0, gt=0)
    # Injected in tests (`httpx.MockTransport`); a fresh client per call
    # otherwise -- one decision call per graded question doesn't warrant a
    # pooled client tied to an event loop.
    transport: httpx.AsyncBaseTransport | None = Field(default=None, exclude=True, repr=False)
    sync_transport: httpx.BaseTransport | None = Field(default=None, exclude=True, repr=False)

    @property
    def _provider(self) -> str:
        return "openrouter"

    @property
    def _endpoint(self) -> str:
        return f"{self.base_url.rstrip('/')}/alpha/decisions"

    def _headers(self) -> dict[str, str]:
        key = self.api_key.get_secret_value()
        if not key:
            raise ModelAuthenticationError("OPENROUTER_API_KEY is not set")
        return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def _body(self, state: State, questions: dict[str, Question]) -> dict[str, Any]:
        return {
            "model": self.model,
            "state": to_openrouter_state(state),
            "questions": {name: _question_to_api(name, q) for name, q in questions.items()},
        }

    def _classify(self, state: State, questions: dict[str, Question]) -> ClassifierResponse:
        body = self._body(state, questions)
        try:
            with httpx.Client(timeout=self.timeout, transport=self.sync_transport) as client:
                response = client.post(self._endpoint, headers=self._headers(), json=body)
        except httpx.TimeoutException as exc:
            raise ModelTimeoutError(f"OpenRouter decision request timed out: {exc}") from exc
        except httpx.HTTPError as exc:
            raise ModelConnectionError(f"Could not reach OpenRouter: {exc}") from exc
        return parse_response(response, questions)

    async def _aclassify(self, state: State, questions: dict[str, Question]) -> ClassifierResponse:
        body = self._body(state, questions)
        try:
            async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
                response = await client.post(self._endpoint, headers=self._headers(), json=body)
        except httpx.TimeoutException as exc:
            raise ModelTimeoutError(f"OpenRouter decision request timed out: {exc}") from exc
        except httpx.HTTPError as exc:
            raise ModelConnectionError(f"Could not reach OpenRouter: {exc}") from exc
        return parse_response(response, questions)


# -- request ---------------------------------------------------------------


def _to_text(content: Any) -> str:
    return content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)


def _question_to_api(name: str, question: Question) -> dict[str, Any]:
    if isinstance(question, Box):
        raise ValueError(f"Question {name!r}: Box questions are not supported by OpenRouterDecisionModel")
    payload: dict[str, Any] = {"type": question.type, "instructions": _to_text(question.instructions)}
    if isinstance(question, Noul):
        if question.criteria is not None:
            criteria = {
                outcome: _to_text(description)
                for outcome, description in (("true", question.criteria.true), ("false", question.criteria.false))
                if description is not None
            }
            if criteria:
                payload["criteria"] = criteria
    elif isinstance(question, Choice):
        # The API allows `null` for "no description needed".
        payload["criteria"] = {
            label: _to_text(description) if description is not None else None
            for label, description in question.criteria.items()
        }
    else:  # Score
        payload["criteria"] = [_to_text(level) for level in question.criteria]
    return payload


def _is_image_block(value: object) -> bool:
    return isinstance(value, Mapping) and value.get("type") == "image" and ("base64" in value or "url" in value)


def _image_part(block: Mapping[str, Any]) -> dict[str, Any]:
    if "base64" in block:
        mime_type = block.get("mime_type") or "image/png"
        url = f"data:{mime_type};base64,{block['base64']}"
    else:
        url = str(block["url"])
        if not url.startswith("data:"):
            raise ValueError("OpenRouter decision models only accept inline (base64) images, not remote URLs")
    return {"type": "image_url", "image_url": {"url": url}}


def to_openrouter_state(state: State) -> str | dict[str, Any] | list[Any]:
    """LangChain `State` -> OpenRouter's `state` field (see module docstring)."""
    if isinstance(state, str):
        return state
    images: list[dict[str, Any]] = []
    token = f"lc-image-{uuid.uuid4().hex}"
    jsonable = _to_jsonable(state, images, token)
    if not images:
        return jsonable
    text = json.dumps(jsonable, ensure_ascii=False)
    parts: list[Any] = []
    position = 0
    for match in re.finditer(rf'"{token}-(\d+)"', text):
        if match.start() > position:
            parts.append(text[position : match.start()])
        parts.append(images[int(match[1])])
        position = match.end()
    if position < len(text):
        parts.append(text[position:])
    return parts


def _to_jsonable(value: Any, images: list[dict[str, Any]], token: str) -> Any:
    if _is_image_block(value):
        images.append(_image_part(value))
        return f"{token}-{len(images) - 1}"
    if isinstance(value, BaseMessage):
        return _to_jsonable(convert_to_openai_messages(value), images, token)
    if isinstance(value, Mapping):
        return {str(k): _to_jsonable(v, images, token) for k, v in value.items()}
    if isinstance(value, Sequence) and not isinstance(value, str | bytes):
        return [_to_jsonable(v, images, token) for v in value]
    return value


# -- response --------------------------------------------------------------


def _error_message(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return response.text[:500] or response.reason_phrase
    error = body.get("error") if isinstance(body, dict) else None
    if isinstance(error, dict) and error.get("message"):
        return str(error["message"])
    return json.dumps(body)[:500]


def parse_response(response: httpx.Response, questions: dict[str, Question]) -> OpenRouterClassifierResponse:
    """Turn an OpenRouter Decisions response into a `ClassifierResponse`,
    raising the matching `langchain_core.exceptions` error for an HTTP error
    and `ModelRefusalError` for a refused or missing answer (fail closed --
    a partial response would otherwise look like a valid one)."""
    if response.status_code >= 400:
        message = f"OpenRouter decision request failed ({response.status_code}): {_error_message(response)}"
        error_cls = _STATUS_ERRORS.get(response.status_code)
        if error_cls is None:
            error_cls = ModelAPIError if response.status_code >= 500 else ModelInvalidRequestError
        raise error_cls(message)

    try:
        body = response.json()
    except ValueError as exc:
        raise ModelAPIError(f"OpenRouter returned a non-JSON decision response: {response.text[:200]}") from exc
    raw_answers = body.get("answers") or {}

    answers: dict[str, Any] = {}
    for name, question in questions.items():
        raw = raw_answers.get(name)
        if not isinstance(raw, dict) or raw.get("type") == "refusal":
            raise ModelRefusalError(f"Decision model gave no answer to question {name!r}")
        if raw.get("type") != question.type:
            raise ModelAPIError(f"Question {name!r}: expected a {question.type!r} answer, got {raw.get('type')!r}")
        answers[name] = _answer(raw, question)

    usage = body.get("usage") if isinstance(body.get("usage"), dict) else None
    cost = usage.get("cost") if usage else None
    return OpenRouterClassifierResponse.model_validate(
        {
            "model": body.get("model") or "",
            "answers": answers,
            "usage": _usage(usage) if usage else None,
            "request_id": body.get("id"),
            "cost": float(cost) if isinstance(cost, int | float) else None,
        }
    )


def _answer(raw: dict[str, Any], question: Question) -> dict[str, Any]:
    if isinstance(question, Noul):
        return {"type": "noul", "noul": raw["noul"]}
    probabilities = raw.get("probabilities") or {}
    if isinstance(question, Choice):
        choice = raw["choice"]
        probabilities = {label: float(probabilities.get(label, 0.0)) for label in question.criteria}
        if not _has_mass(probabilities):
            probabilities[choice] = 1.0
        confidence = raw.get("confidence")
        return {
            "type": "choice",
            "choice": choice,
            "probabilities": probabilities,
            "confidence": confidence if confidence is not None else probabilities.get(choice, 0.0),
        }
    # Score
    levels = range(len(question.criteria))
    probs = {i: float(probabilities.get(str(i), probabilities.get(i, 0.0))) for i in levels}
    confidence = raw.get("confidence")
    return {
        "type": "score",
        "score": raw["score"],
        "legend": dict(enumerate(question.criteria)),
        "probabilities": probs,
        "confidence": confidence if confidence is not None else max(probs.values(), default=0.0),
    }


def _has_mass(probabilities: dict[str, float]) -> bool:
    """Whether the provider reported any probability mass at all (some
    models only return `choice`)."""
    return any(p > 0 for p in probabilities.values())


def _usage(usage: dict[str, Any]) -> dict[str, Any]:
    """OpenRouter's usage -> LangChain `UsageMetadata` (`cost` goes on
    `OpenRouterClassifierResponse` instead)."""
    result: dict[str, Any] = {
        "input_tokens": int(usage.get("input_tokens") or 0),
        "output_tokens": int(usage.get("output_tokens") or 0),
    }
    cached = (usage.get("input_tokens_details") or {}).get("cached_tokens")
    if cached:
        result["input_token_details"] = {"cache_read": int(cached)}
    return result
