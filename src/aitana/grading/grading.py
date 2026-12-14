"""Builds the grading prompt and invokes the LLM for a single question.

Prompt split:
  - SYSTEM message: grading instructions (rubric, expected points, grading
    scale) -- comes from the rubric, same for every
    student.
  - HUMAN message: the student's own answer text, verbatim -- plus, for a
    `Question.include_images` question, the images extracted from the
    answer as LangChain standard `image` content blocks (converted to each
    provider's own shape by its integration).
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from langchain.agents import create_agent
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage

from .models import (
    ExtractedImage,
    Grade,
    GradeTrace,
    GradingLevel,
    Question,
    blank_level,
    grade_schema_for_scale,
    ordered_levels,
)
from .sandbox import get_python_sandbox_tool

if TYPE_CHECKING:
    from langchain_core.tools import BaseTool

logger = logging.getLogger(__name__)

SYSTEM_PROMPT_TEMPLATE = """\
You are a teaching assistant grading a master's-level student's answer to a
hands-on lab question. Grade at a COARSE level only: the goal is fast,
a reliable level and an honest assessment, not a precise score.
{rubric_context_section}
# Question
{question}
{context_section}
# Grading instructions
{rubric}
{model_answer_section}
# Points a good answer should cover
{expected_points}
{outputs_section}{images_section}{python_tool_section}
# Grading
Assign exactly one level:
{grading_levels}

Then write the teacher feedback: an internal, critical assessment that is never
shown to the student. Focus on mistakes, misalignments with the grading
instructions or model answer, inaccuracies and missing points; be concrete and
brief, and justify the level you assigned.
{student_feedback_section}"""

# Only appended when the rubric gives per-question feedback to students
# (`Rubric.question_feedback`).
_STUDENT_FEEDBACK_SECTION = """
Also give short (2-3 sentence), specific feedback addressed directly to the
student: what they got right and, more importantly, what they are missing.
"""

# Only interpolated when Question.needs_python_sandbox is set (see
# build_system_prompt) -- the tool's own description (grading/sandbox.py)
# already tells the model how to call it; this just tells it *when* it's
# worth bothering, since most rubric text alone wouldn't suggest running code.
_PYTHON_TOOL_SECTION = """
# Tool available
You have a Python sandbox tool. Use it if running code would help you judge
this answer -- e.g. to check a claimed command's output or verify a
computation -- but it's optional: skip it if the rubric can be judged from
the answer text alone.
"""


_OUTPUTS_SECTION = """
# Cell outputs
The student's answer includes the outputs their code produced when they ran
it, each one after its code under a `--- output ---` line. Use them as
evidence of what the code actually does. Code with no output after it was
not run (or produced nothing).
"""

_IMAGES_SECTION = """
# Figures
{count} image(s) produced by the student's code (e.g. plots) are attached
to the answer, in order. Judge them against the grading instructions as
part of the answer: what they actually show matters more than what the
code seems to intend.
"""

_NO_IMAGES_SECTION = """
# Figures
This question expects figures, but none were found in the student's answer
(the code was not run, failed, or produced no image). Take that into account.
"""


def build_grading_section(grading_scale: list[GradingLevel]) -> str:
    """Render a rubric's grading_scale as the prompt's `- id: description`
    list, worst to best. Scores are not part of the prompt: the LLM picks a
    level by its description."""
    return "\n".join(f"- {level.id}: {level.description}" for level in ordered_levels(grading_scale))


def build_system_prompt(
    question: Question,
    grading_scale: list[GradingLevel],
    image_count: int = 0,
    *,
    rubric_context: str | None = None,
    student_feedback: bool = True,
) -> str:
    points = "\n".join(f"- {p}" for p in question.expected_points) or "(none specified)"
    # Rubric-wide background (Rubric.context), shared by every question --
    # placed before the question itself; the per-question `# Context` below
    # narrows it down.
    rubric_context_section = (
        f"\n# Assignment context\n{rubric_context.strip()}\n" if rubric_context and rubric_context.strip() else ""
    )
    context_section = f"\n# Context\n{question.context.strip()}\n" if question.context else ""
    # Only rendered when the question has one (see Question.model_answer's
    # docstring) -- most questions don't, and omitting the heading entirely
    # avoids implying "no canonical answer" is itself meaningful feedback.
    model_answer_section = f"\n# Model answer\n{question.model_answer.strip()}\n" if question.model_answer else ""
    python_tool_section = _PYTHON_TOOL_SECTION if question.needs_python_sandbox else ""
    outputs_section = _OUTPUTS_SECTION if question.include_outputs else ""
    images_section = ""
    if question.include_images:
        images_section = _IMAGES_SECTION.format(count=image_count) if image_count else _NO_IMAGES_SECTION
    return SYSTEM_PROMPT_TEMPLATE.format(
        rubric_context_section=rubric_context_section,
        question=question.question.strip(),
        context_section=context_section,
        rubric=question.rubric.strip(),
        model_answer_section=model_answer_section,
        expected_points=points,
        outputs_section=outputs_section,
        images_section=images_section,
        python_tool_section=python_tool_section,
        grading_levels=build_grading_section(grading_scale),
        student_feedback_section=_STUDENT_FEEDBACK_SECTION if student_feedback else "",
    )


def build_human_message(student_answer: str, images: Sequence[ExtractedImage] = ()) -> HumanMessage:
    """The student's answer verbatim; with images, a text block followed by
    one standard `image` block per image."""
    if not images:
        return HumanMessage(content=student_answer)
    blocks: list[dict] = [{"type": "text", "text": student_answer or "(no text answer)"}]
    blocks.extend({"type": "image", "base64": image.data, "mime_type": image.mime_type} for image in images)
    return HumanMessage(content=blocks)


async def _grade_with_tools(
    chat_model: BaseChatModel, tools: list[BaseTool], system_prompt: str, human_message: HumanMessage, schema: type
) -> dict:
    """Call an agent with the available tools for this answer.
    Note that this is typically overkill for no-tool answers, but
    you know: DRY.

    Returns the agent's full ainvoke() result (not just structured_response)
    -- grade_answer's trace-building needs the intermediate `messages` too
    (for whatever thinking/tool-call content they carry), not just the final
    parsed grade.
    """
    agent = create_agent(
        model=chat_model,
        tools=tools,
        response_format=schema,
    )
    return await agent.ainvoke({"messages": [SystemMessage(content=system_prompt), human_message]})


def _model_identity(chat_model: BaseChatModel) -> str:
    """Best-effort model name for a GradeTrace when the caller doesn't pass
    one explicitly -- all four of grading/llm.py's providers expose a
    `model_name` or `model` attribute (`ChatOpenRouter` aliases its field as
    `model_name`; `ChatOpenAI`/`ChatAnthropic`/`ChatOllama` all use `model`
    directly), but neither is guaranteed across every `BaseChatModel`
    implementation in general, hence the class-name fallback. In practice
    this is only a fallback for a fallback: every real call site
    (`worker/tasks.py`) passes `provider`/`model` explicitly from `Settings`,
    so this only fires if a future caller doesn't."""
    return getattr(chat_model, "model_name", None) or getattr(chat_model, "model", None) or type(chat_model).__name__


def _extract_thinking(messages: list[BaseMessage]) -> str | None:
    """Best-effort extraction of any reasoning/"thinking" content a
    provider's response included on an AIMessage, normalized to one flat
    string regardless of which of this project's four providers produced it
    -- `GradeTrace.thinking` is a provider-agnostic field, not a grab-bag of
    each provider's own response shape (see llm.py's `get_chat_model` for
    what actually turns reasoning *on* per provider in the first place).

    Checked shapes, each verified against the actual installed client
    source, not guessed (see AGENTS.md's "Reasoning/thinking capture across
    providers"):

      - Ollama (`langchain-ollama` 1.1.0) and OpenRouter
        (`langchain-openrouter` 0.2.9) both normalize their provider's raw
        reasoning text into `additional_kwargs["reasoning_content"]` (a
        plain string) -- the same key, so one check covers both.
      - OpenAI (`langchain-openai` 1.6.0), Responses API only: a
        `{"type": "reasoning", "summary": [{"text": ...}, ...]}` block
        inside `message.content` (a list of blocks, not a plain string,
        once `output_version="responses/v1"` is set) -- the text lives
        nested under `summary`, not directly on the block.
      - Anthropic (`langchain-anthropic` 1.7.2): a `{"type": "thinking",
        "thinking": "..."}` block inside `message.content` -- note the text
        is under the `thinking` key, not `text`. A `{"type":
        "redacted_thinking"}` block (Anthropic's safety filtering redacted
        that segment) has no recoverable text, so it's surfaced as an
        explicit marker instead of silently dropped -- a trace reader
        should be able to tell "there was reasoning here we can't show"
        apart from "there was no reasoning at all".

    Returns `None` if nothing recognizable was found -- meaning this call's
    provider/model didn't expose anything, not that extraction failed.
    """
    chunks: list[str] = []
    for message in messages:
        if not isinstance(message, AIMessage):
            continue

        reasoning_content = message.additional_kwargs.get("reasoning_content")
        if isinstance(reasoning_content, str) and reasoning_content.strip():
            chunks.append(reasoning_content.strip())

        if not isinstance(message.content, list):
            continue
        for block in message.content:
            if not isinstance(block, dict):
                continue
            block_type = block.get("type")
            if block_type == "reasoning":
                for summary_part in block.get("summary") or []:
                    if isinstance(summary_part, dict) and summary_part.get("text"):
                        chunks.append(summary_part["text"].strip())
            elif block_type == "thinking" and block.get("thinking"):
                chunks.append(block["thinking"].strip())
            elif block_type == "redacted_thinking":
                chunks.append("[reasoning segment redacted by the provider]")

    return "\n\n".join(chunks) if chunks else None


def _extract_tool_calls(messages: list[BaseMessage]) -> list[dict]:
    """Pairs each AIMessage tool call with its corresponding ToolMessage
    result, in call order -- for a `needs_python_sandbox` question, this is
    the executed code plus its output, often the most useful part of a trace
    for diagnosing a grade."""
    tool_results_by_id = {m.tool_call_id: m.content for m in messages if isinstance(m, ToolMessage)}
    calls = []
    for message in messages:
        if not isinstance(message, AIMessage):
            continue
        for call in message.tool_calls or []:
            calls.append(
                {
                    "tool": call.get("name"),
                    "args": call.get("args"),
                    "output": tool_results_by_id.get(call.get("id")),
                }
            )
    return calls


def _extract_usage(messages: list[BaseMessage]) -> tuple[int | None, int | None, int | None]:
    """Sums LangChain's standardized `usage_metadata` across every AIMessage
    in the agent run -- a `needs_python_sandbox` question may involve more
    than one LLM round-trip (tool call, then final answer), each consuming
    tokens."""
    prompt_tokens = completion_tokens = total_tokens = None
    for message in messages:
        usage = getattr(message, "usage_metadata", None)
        if not usage:
            continue
        prompt_tokens = (prompt_tokens or 0) + (usage.get("input_tokens") or 0)
        completion_tokens = (completion_tokens or 0) + (usage.get("output_tokens") or 0)
        total_tokens = (total_tokens or 0) + (usage.get("total_tokens") or 0)
    return prompt_tokens, completion_tokens, total_tokens


# `response_metadata` keys never worth surfacing in `grading_info`'s
# `provider_details`: per-request ids/timestamps, things already reported
# elsewhere in the dict (model name, cost), and LangChain's own bookkeeping.
_SKIPPED_RESPONSE_METADATA = {
    "id",
    "created_at",
    "model",
    "model_name",
    "model_provider",
    "output_version",
    "cost",
}


def _sum_token_details(messages: list[BaseMessage]) -> dict[str, int]:
    """Sums `usage_metadata`'s standard token counts plus whatever
    `input_token_details`/`output_token_details` sub-counts (cache_read,
    cache_creation, reasoning, audio, ...) a provider reported -- each one
    only appears if at least one call reported it."""
    tokens: dict[str, int] = {}
    for message in messages:
        usage = getattr(message, "usage_metadata", None)
        if not usage:
            continue
        counts = {
            "input": usage.get("input_tokens"),
            "output": usage.get("output_tokens"),
            "total": usage.get("total_tokens"),
            **(usage.get("input_token_details") or {}),
            **(usage.get("output_token_details") or {}),
        }
        for key, value in counts.items():
            if isinstance(value, int) and not isinstance(value, bool):
                tokens[key] = tokens.get(key, 0) + value
    return tokens


def build_grading_info(
    *,
    provider: str,
    model: str,
    question: Question,
    messages: list[BaseMessage],
    elapsed_seconds: float,
    blank_short_circuit: bool,
    image_count: int = 0,
    reasoning_effort: str | None = None,
) -> dict[str, Any]:
    """Compact, provider-agnostic summary of one grading call, stored on
    `AnsweredQuestion.grading_info` for the submission page's info tooltip
    (the full prompt/thinking/tool transcript stays in `GradingTrace`).

    Sparse on purpose: a key is only present when there's something to say
    -- every provider reports a different subset (OpenRouter is the only one
    returning a `cost`, Ollama reports durations, OpenAI a service tier,
    ...), so the frontend just renders whatever is there. Scalar
    `response_metadata` entries of the final LLM response land as-is under
    `provider_details`, so a provider-specific field shows up without this
    function knowing about it.
    """
    ai_messages = [m for m in messages if isinstance(m, AIMessage)]
    info: dict[str, Any] = {
        "provider": provider,
        "model": model,
        "graded_at": datetime.now(UTC).isoformat(),
        "elapsed_seconds": round(elapsed_seconds, 3),
        "llm_calls": len(ai_messages),
        # Always present, unlike the sparse keys below: `None` ("provider
        # default, no effort requested") must be distinguishable from an
        # answer graded before the effort was recorded at all.
        "reasoning_effort": reasoning_effort,
    }
    if blank_short_circuit:
        info["blank_short_circuit"] = True

    features = []
    if question.needs_python_sandbox:
        features.append("python_sandbox")
    if question.include_outputs:
        features.append("cell_outputs")
    if question.include_images:
        features.append("images")
    if features:
        info["features"] = features
    if image_count:
        info["image_count"] = image_count
    if tool_call_count := sum(len(m.tool_calls or []) for m in ai_messages):
        info["tool_calls"] = tool_call_count

    if tokens := _sum_token_details(messages):
        info["tokens"] = tokens
    costs = [
        m.response_metadata["cost"] for m in ai_messages if isinstance(m.response_metadata.get("cost"), int | float)
    ]
    if costs:
        info["cost"] = sum(costs)

    if ai_messages:
        metadata = ai_messages[-1].response_metadata or {}
        # The provider's own name for the model, when it differs from what
        # was asked for (e.g. a dated snapshot behind an alias).
        reported = metadata.get("model_name") or metadata.get("model")
        if isinstance(reported, str) and reported != model:
            info["model_reported"] = reported
        details = {
            key: value
            for key, value in metadata.items()
            if key not in _SKIPPED_RESPONSE_METADATA and isinstance(value, str | int | float | bool) and value != ""
        }
        if details:
            info["provider_details"] = details
    return info


async def grade_answer(
    chat_model: BaseChatModel,
    question: Question,
    student_answer: str,
    grading_scale: list[GradingLevel],
    *,
    provider: str | None = None,
    model: str | None = None,
    reasoning_effort: str | None = None,
    on_trace: Callable[[GradeTrace], None] | None = None,
    images: Sequence[ExtractedImage] = (),
    rubric_context: str | None = None,
    student_feedback: bool = True,
) -> Grade:
    """Grade one answer, returning the `Grade`.

    `student_feedback` (`Rubric.question_feedback`): whether to also write the
    student-facing `Grade.feedback`. The internal `teacher_feedback` is always
    written.

    Async (`agent.ainvoke`): the worker grades a submission's questions
    concurrently on one event loop, and the API's `test-answer` endpoint
    awaits it directly.

    `provider`/`model` and `on_trace` are optional and keyword-only
    (`POST /rubrics/{id}/test-answer` passes neither). When `on_trace` is
    given, it's called exactly once, on both the blank-answer short-circuit
    and the real-LLM path, with a
    `GradeTrace` capturing everything about the call beyond the `Grade`
    itself -- see that class's docstring. `worker/tasks.py` is the only
    current caller that passes it, to persist a `GradingTrace` row per
    question graded.

    `images` are attached to the human message (see `build_human_message`);
    the caller decides whether to pass any (`Question.include_images`).

    `rubric_context` is the owning rubric's `Rubric.context` (rubric-wide
    background, see `build_system_prompt`).

    `reasoning_effort` is informational only (the chat model is already
    configured with it) -- recorded in the trace's `info` (see
    `build_grading_info`).
    """
    logger.debug("Grading %s: %d char(s) of answer text", question.id, len(student_answer))

    # Built unconditionally (cheap, no network) even for a blank answer, so a
    # trace always has the exact prompt that would have been sent -- useful
    # context even when no LLM call was actually made for it.
    system_prompt = build_system_prompt(
        question,
        grading_scale,
        image_count=len(images),
        rubric_context=rubric_context,
        student_feedback=student_feedback,
    )

    def _emit(
        grade: Grade, *, blank_short_circuit: bool, elapsed: float, messages: list[BaseMessage] | None = None
    ) -> None:
        if on_trace is None:
            return
        messages = messages or []
        prompt_tokens, completion_tokens, total_tokens = _extract_usage(messages)
        trace_provider = provider or "unknown"
        trace_model = model or _model_identity(chat_model)
        on_trace(
            GradeTrace(
                provider=trace_provider,
                model=trace_model,
                system_prompt=system_prompt,
                student_answer=student_answer,
                grade=grade,
                blank_short_circuit=blank_short_circuit,
                thinking=_extract_thinking(messages),
                tool_calls=_extract_tool_calls(messages),
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
                elapsed_seconds=elapsed,
                image_count=len(images),
                info=build_grading_info(
                    provider=trace_provider,
                    model=trace_model,
                    question=question,
                    messages=messages,
                    elapsed_seconds=elapsed,
                    blank_short_circuit=blank_short_circuit,
                    image_count=len(images),
                    reasoning_effort=reasoning_effort,
                ),
            )
        )

    if not student_answer.strip() and not images:
        # Short-circuit blank answers instead of paying for an LLM call.
        # The scale's score-0 level is, by definition, what a blank answer
        # gets (see `GradingScale`).
        logger.info("%s: blank answer, skipping LLM call", question.id)
        blank_text = "No answer was provided for this question."
        grade = Grade(
            level=blank_level(grading_scale).id,
            feedback=blank_text if student_feedback else None,
            teacher_feedback=blank_text,
        )
        _emit(grade, blank_short_circuit=True, elapsed=0.0)
        return grade

    schema = grade_schema_for_scale(grading_scale, student_feedback)
    logger.debug("%s: system prompt:\n%s", question.id, system_prompt)

    logger.info(
        "%s: calling LLM%s%s...",
        question.id,
        " (with python sandbox)" if question.needs_python_sandbox else "",
        f" with {len(images)} image(s)" if images else "",
    )
    start = time.perf_counter()

    tools = []
    if question.needs_python_sandbox:
        tools.append(get_python_sandbox_tool())

    human_message = build_human_message(student_answer, images)
    result = await _grade_with_tools(chat_model, tools, system_prompt, human_message, schema)
    raw = result["structured_response"]
    messages: list[BaseMessage] = result.get("messages", [])

    # Normalize back to the stable `Grade` shape -- `raw` is an instance of
    # the one-off schema grade_schema_for_scale() just built, not `Grade`
    # itself (see that function's docstring for why the two are separate).
    grade = Grade(
        level=raw.level,
        feedback=raw.feedback if student_feedback else None,
        teacher_feedback=raw.teacher_feedback,
    )
    elapsed = time.perf_counter() - start
    logger.info("%s: graded as %s in %.2fs", question.id, grade.level, elapsed)
    logger.debug("%s teacher feedback: %s", question.id, grade.teacher_feedback)
    _emit(grade, blank_short_circuit=False, elapsed=elapsed, messages=messages)
    return grade
