import pytest
from langchain_core.messages import AIMessage
from pydantic import ValidationError

from aitana.grading import grading
from aitana.grading.grading import build_system_prompt, grade_answer
from aitana.grading.models import (
    DEFAULT_GRADING_SCALE,
    Grade,
    GradeTrace,
    GradingLevel,
    Question,
    grade_schema_for_scale,
)

# Deliberately listed best-first: order comes from the scores, not the list.
PASS_FAIL = [
    GradingLevel(id="pass", description="Met the bar.", score=1),
    GradingLevel(id="fail", description="Did not meet the bar.", score=0),
]


class _FakeChatModel:
    """Stands in for the `chat_model` argument. `grade_answer` always routes
    through `create_agent` now (see grading._grade_with_tools), so this only
    needs to be a distinguishable object to pass through as `model` -- tests
    that reach the LLM call fake out `create_agent` itself rather than
    relying on any real chat-model interface here."""

    def __init__(self, grade: Grade):
        self._grade = grade


def _fake_create_agent(expected: Grade, captured: dict | None = None):
    """Builds a fake `create_agent` replacement whose compiled "agent" just
    returns `expected` as the structured_response, capturing the kwargs
    create_agent was called with (and the invoke() state) into `captured`
    for tests that want to assert on them."""
    if captured is None:
        captured = {}

    class _FakeCompiledAgent:
        async def ainvoke(self, state):
            captured["state"] = state
            return {"structured_response": expected}

    def _create_agent(*, model, tools, response_format):
        captured["model"] = model
        captured["tools"] = tools
        captured["response_format"] = response_format
        return _FakeCompiledAgent()

    return _create_agent


def _question(**overrides) -> Question:
    defaults = dict(
        id="answer1",
        title="Some question",
        question="What happened and why?",
        rubric="Rubric text",
        expected_points=["a key point"],
    )
    defaults.update(overrides)
    return Question(**defaults)


async def test_grade_answer_short_circuits_blank_answers_without_calling_llm():
    question = _question()
    fake_model = _FakeChatModel(Grade(level="solid", feedback="should never be returned"))

    result = await grade_answer(fake_model, question, "   ", DEFAULT_GRADING_SCALE)

    assert result.level == "not_attempted"  # the default scale's score-0 level
    assert "No answer" in result.feedback


async def test_grade_answer_blank_short_circuit_uses_the_zero_level_of_a_custom_scale():
    """The blank-answer short-circuit doesn't hardcode "not_attempted" --
    it's whichever level scores 0, wherever it sits in the list."""
    question = _question()
    fake_model = _FakeChatModel(Grade(level="pass", feedback="should never be returned"))

    result = await grade_answer(fake_model, question, "", PASS_FAIL)

    assert result.level == "fail"


async def test_grade_answer_returns_llm_structured_output_for_nonblank_answers(monkeypatch):
    question = _question()
    expected = Grade(level="almost_there", feedback="Close, but missing the fix.")
    fake_model = _FakeChatModel(expected)

    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected))

    result = await grade_answer(fake_model, question, "My answer text", DEFAULT_GRADING_SCALE)

    assert result == expected


def test_build_system_prompt_includes_question_rubric_and_expected_points():
    question = _question(
        question="Why can't the containers resolve each other?",
        rubric="Explain the isolation issue.",
        expected_points=["mentions DNS", "mentions fix"],
    )

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "Why can't the containers resolve each other?" in prompt
    assert "Explain the isolation issue." in prompt
    assert "- mentions DNS" in prompt
    assert "- mentions fix" in prompt


def test_build_system_prompt_handles_no_expected_points():
    question = _question(expected_points=[])

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "(none specified)" in prompt


def test_build_system_prompt_omits_context_section_when_absent():
    question = _question(context=None)

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "# Context" not in prompt


def test_build_system_prompt_includes_context_when_present():
    question = _question(context="The student had already run `docker compose up -d`.")

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "# Context" in prompt
    assert "The student had already run `docker compose up -d`." in prompt


def test_build_system_prompt_omits_rubric_context_when_absent():
    assert "# Assignment context" not in build_system_prompt(_question(), DEFAULT_GRADING_SCALE)
    assert "# Assignment context" not in build_system_prompt(_question(), DEFAULT_GRADING_SCALE, rubric_context="  ")


def test_build_system_prompt_includes_rubric_context_before_question_and_its_context():
    question = _question(question="What does `docker ps` show?", context="Step 3 of the lab.")

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE, rubric_context="Lab on Docker networking.")

    assert "# Assignment context\nLab on Docker networking." in prompt
    assert prompt.index("# Assignment context") < prompt.index("# Question") < prompt.index("# Context")


async def test_grade_answer_passes_rubric_context_into_trace_prompt(monkeypatch):
    expected = Grade(level="solid", feedback="ok")
    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected))
    traces: list[GradeTrace] = []
    await grade_answer(
        _FakeChatModel(expected),
        _question(),
        "answer",
        DEFAULT_GRADING_SCALE,
        on_trace=traces.append,
        rubric_context="Shared lab background.",
    )
    assert "Shared lab background." in traces[0].system_prompt


def test_build_system_prompt_renders_grading_scale_as_grading_section():
    question = _question()
    prompt = build_system_prompt(question, PASS_FAIL)

    assert "# Grading" in prompt
    # Worst to best, by score -- and scores themselves stay out of the prompt.
    assert "- fail: Did not meet the bar.\n- pass: Met the bar." in prompt
    assert "fail (0)" not in prompt and ": 0" not in prompt
    assert "not_attempted" not in prompt


def test_grade_schema_for_scale_accepts_only_configured_levels():
    schema = grade_schema_for_scale(PASS_FAIL)

    assert schema(level="pass", teacher_feedback="t", feedback="ok").level == "pass"
    with pytest.raises(ValidationError):
        schema(level="almost_there", teacher_feedback="t", feedback="not a level in this scale")


def test_grade_schema_asks_for_student_feedback_only_when_enabled():
    with_student = grade_schema_for_scale(PASS_FAIL)
    without = grade_schema_for_scale(PASS_FAIL, student_feedback=False)
    assert set(with_student.model_fields) == {"level", "teacher_feedback", "feedback"}
    assert set(without.model_fields) == {"level", "teacher_feedback"}


def test_build_system_prompt_student_feedback_section_is_optional():
    question = _question()
    assert "addressed directly to the\nstudent" in build_system_prompt(question, PASS_FAIL)
    off = build_system_prompt(question, PASS_FAIL, student_feedback=False)
    assert "addressed directly to the\nstudent" not in off
    assert "teacher feedback" in off


async def test_blank_answer_without_student_feedback_has_only_teacher_feedback():
    grade = await grade_answer(
        _FakeChatModel(Grade(level="pass")), _question(), "  ", PASS_FAIL, student_feedback=False
    )
    assert grade.feedback is None
    assert grade.teacher_feedback


async def test_grade_answer_drops_student_feedback_when_disabled(monkeypatch):
    class _Raw:
        level = "pass"
        teacher_feedback = "Misses the key point."

    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(_Raw()))
    grade = await grade_answer(
        _FakeChatModel(Grade(level="pass")), _question(), "an answer", PASS_FAIL, student_feedback=False
    )
    assert grade == Grade(level="pass", feedback=None, teacher_feedback="Misses the key point.")


def test_build_system_prompt_omits_python_tool_section_by_default():
    question = _question()

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "# Tool available" not in prompt


def test_build_system_prompt_includes_python_tool_section_when_needs_python_sandbox():
    question = _question(needs_python_sandbox=True)

    prompt = build_system_prompt(question, DEFAULT_GRADING_SCALE)

    assert "# Tool available" in prompt
    assert "Python sandbox" in prompt


async def test_grade_answer_passes_no_tools_to_create_agent_when_sandbox_not_needed(monkeypatch):
    """A question that doesn't need the sandbox still goes through
    create_agent (see grading._grade_with_tools) but with an empty tools
    list, rather than skipping the agent path entirely."""

    question = _question(needs_python_sandbox=False)
    expected = Grade(level="solid", feedback="Looks right.")
    fake_model = _FakeChatModel(expected)
    captured: dict = {}

    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected, captured))

    result = await grade_answer(fake_model, question, "My answer text", DEFAULT_GRADING_SCALE)

    assert result == expected
    assert captured["tools"] == []


async def test_grade_answer_emits_trace_on_blank_short_circuit():
    """on_trace still fires for a blank answer, even though no LLM call is
    made -- system_prompt is populated (it's cheap to build), but there's no
    thinking/tool_calls/usage to report."""
    question = _question()
    fake_model = _FakeChatModel(Grade(level="solid", feedback="unused"))
    captured: list[GradeTrace] = []

    result = await grade_answer(
        fake_model,
        question,
        "   ",
        DEFAULT_GRADING_SCALE,
        provider="openai",
        model="gpt-4o-mini",
        on_trace=captured.append,
    )

    assert result.level == "not_attempted"
    assert len(captured) == 1
    trace = captured[0]
    assert trace.blank_short_circuit is True
    assert trace.provider == "openai"
    assert trace.model == "gpt-4o-mini"
    assert "What happened and why?" in trace.system_prompt
    assert trace.student_answer == "   "
    assert trace.grade == result
    assert trace.thinking is None
    assert trace.tool_calls == []
    assert trace.prompt_tokens is None


async def test_grade_answer_emits_trace_for_a_real_llm_call(monkeypatch):
    question = _question()
    expected = Grade(level="almost_there", feedback="Close.")
    fake_model = _FakeChatModel(expected)
    captured: list[GradeTrace] = []

    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected))

    result = await grade_answer(
        fake_model,
        question,
        "My answer text",
        DEFAULT_GRADING_SCALE,
        provider="openai",
        model="gpt-4o-mini",
        on_trace=captured.append,
    )

    assert result == expected
    assert len(captured) == 1
    trace = captured[0]
    assert trace.blank_short_circuit is False
    assert trace.grade == expected
    assert trace.student_answer == "My answer text"
    assert trace.elapsed_seconds >= 0


async def test_grade_answer_without_on_trace_calls_nothing():
    """Every pre-existing call site (no on_trace given) sees no behavior
    change at all -- the callback is simply never invoked."""
    question = _question()
    fake_model = _FakeChatModel(Grade(level="solid", feedback="f"))

    result = await grade_answer(fake_model, question, "", DEFAULT_GRADING_SCALE)

    assert result.level == "not_attempted"


async def test_grade_answer_trace_extracts_tool_calls_and_thinking(monkeypatch):
    """A needs_python_sandbox question's agent run produces intermediate
    AIMessage/ToolMessage traffic -- the trace should capture the tool call
    (name/args/output) and any reasoning content/usage metadata found on the
    AIMessages, not just the final structured grade."""
    from langchain_core.messages import ToolMessage

    question = _question(needs_python_sandbox=True)
    expected = Grade(level="solid", feedback="Verified via code.")
    fake_model = _FakeChatModel(Grade(level="solid", feedback="unused"))
    captured: list[GradeTrace] = []

    messages = [
        AIMessage(
            content="",
            tool_calls=[{"name": "python_sandbox", "args": {"code": "print(1+1)"}, "id": "call_1"}],
            additional_kwargs={"reasoning_content": "Let me check by running the code."},
            usage_metadata={"input_tokens": 10, "output_tokens": 5, "total_tokens": 15},
        ),
        ToolMessage(content="2", tool_call_id="call_1"),
        AIMessage(content="Final.", usage_metadata={"input_tokens": 20, "output_tokens": 8, "total_tokens": 28}),
    ]

    def _create_agent(*, model, tools, response_format):
        class _FakeCompiledAgent:
            async def ainvoke(self, state):
                return {"structured_response": expected, "messages": messages}

        return _FakeCompiledAgent()

    monkeypatch.setattr(grading, "create_agent", _create_agent)

    result = await grade_answer(
        fake_model,
        question,
        "My answer text",
        DEFAULT_GRADING_SCALE,
        provider="openai",
        model="gpt-4o-mini",
        on_trace=captured.append,
    )

    assert result == expected
    trace = captured[0]
    assert trace.thinking == "Let me check by running the code."
    assert trace.tool_calls == [{"tool": "python_sandbox", "args": {"code": "print(1+1)"}, "output": "2"}]
    assert trace.prompt_tokens == 30
    assert trace.completion_tokens == 13
    assert trace.total_tokens == 43


def test_extract_thinking_returns_none_with_no_recognizable_content():
    from aitana.grading.grading import _extract_thinking

    assert _extract_thinking([AIMessage(content="just a plain answer")]) is None
    assert _extract_thinking([]) is None


def test_extract_thinking_reads_reasoning_content_key():
    """Ollama and OpenRouter's shape (see llm.py's get_chat_model docstring)
    -- a plain string under additional_kwargs['reasoning_content']."""
    from aitana.grading.grading import _extract_thinking

    messages = [AIMessage(content="answer", additional_kwargs={"reasoning_content": "because X implies Y"})]
    assert _extract_thinking(messages) == "because X implies Y"


def test_extract_thinking_reads_openai_responses_api_reasoning_block():
    """OpenAI's Responses-API shape: a {"type": "reasoning", "summary": [...]}
    content block, with the actual text nested under `summary`, not directly
    on the block -- a real bug this project's first extraction pass had
    (checked `block["text"]` directly), caught by reading langchain-openai's
    own documented example rather than guessing."""
    from aitana.grading.grading import _extract_thinking

    messages = [
        AIMessage(
            content=[
                {
                    "type": "reasoning",
                    "summary": [
                        {"type": "summary_text", "text": "Step 1..."},
                        {"type": "summary_text", "text": "Step 2..."},
                    ],
                },
                {"type": "text", "text": "final answer"},
            ]
        )
    ]
    assert _extract_thinking(messages) == "Step 1...\n\nStep 2..."


def test_extract_thinking_reads_anthropic_thinking_block():
    """Anthropic's shape: a {"type": "thinking", "thinking": "..."} content
    block -- note the text key is `thinking`, not `text`."""
    from aitana.grading.grading import _extract_thinking

    messages = [
        AIMessage(
            content=[
                {"type": "thinking", "thinking": "Let me work through this..."},
                {"type": "text", "text": "answer"},
            ]
        )
    ]
    assert _extract_thinking(messages) == "Let me work through this..."


def test_extract_thinking_surfaces_redacted_thinking_as_a_marker():
    """A redacted_thinking block has no recoverable text -- surfaced as an
    explicit marker so a trace reader can tell "reasoning happened but is
    hidden" apart from "no reasoning happened at all"."""
    from aitana.grading.grading import _extract_thinking

    messages = [AIMessage(content=[{"type": "redacted_thinking"}, {"type": "text", "text": "answer"}])]
    assert _extract_thinking(messages) == "[reasoning segment redacted by the provider]"


async def test_grade_answer_routes_through_create_agent_when_needs_python_sandbox(monkeypatch):
    """The needs_python_sandbox path builds an agent (with the sandbox tool
    bound in) instead of calling with_structured_output directly, and reads
    the result back off the agent's `structured_response` state key.

    Uses a fake create_agent rather than a real Deno/Pyodide sandbox -- see
    grading/sandbox.py's `get_python_sandbox_tool` for why constructing the
    tool itself never requires Deno to be installed, which is what makes
    this fake safe to use without Deno present in the test environment.
    """
    expected = Grade(level="almost_there", feedback="Ran the code, close but off by one.")
    captured: dict = {}

    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected, captured))
    question = _question(needs_python_sandbox=True)
    fake_model = _FakeChatModel(Grade(level="solid", feedback="should never be returned"))

    result = await grade_answer(fake_model, question, "My answer text", DEFAULT_GRADING_SCALE)

    assert result == expected
    assert captured["model"] is fake_model
    assert len(captured["tools"]) == 1
    assert captured["tools"][0].name == "python_sandbox"
    messages = captured["state"]["messages"]
    assert messages[1].content == "My answer text"


def test_build_system_prompt_outputs_and_images_sections_only_when_enabled():
    plain = build_system_prompt(_question(), DEFAULT_GRADING_SCALE)
    assert "# Cell outputs" not in plain and "# Figures" not in plain

    toggled = _question(include_outputs=True, include_images=True)
    with_images = build_system_prompt(toggled, DEFAULT_GRADING_SCALE, image_count=2)
    assert "# Cell outputs" in with_images
    assert "2 image(s)" in with_images
    assert "none were found" in build_system_prompt(toggled, DEFAULT_GRADING_SCALE, image_count=0)


async def test_grade_answer_attaches_images_to_human_message(monkeypatch):
    from aitana.grading.models import ExtractedImage

    expected = Grade(level="solid", feedback="Nice plot.")
    captured: dict = {}
    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected, captured))
    traces: list[GradeTrace] = []

    await grade_answer(
        _FakeChatModel(expected),
        _question(include_images=True),
        "plt.hist(x)",
        DEFAULT_GRADING_SCALE,
        images=[ExtractedImage(mime_type="image/png", data="AAAA")],
        on_trace=traces.append,
    )

    human = captured["state"]["messages"][1]
    assert human.content == [
        {"type": "text", "text": "plt.hist(x)"},
        {"type": "image", "base64": "AAAA", "mime_type": "image/png"},
    ]
    assert traces[0].image_count == 1


async def test_grade_answer_without_images_keeps_plain_string_message(monkeypatch):
    expected = Grade(level="solid", feedback="ok")
    captured: dict = {}
    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected, captured))

    await grade_answer(_FakeChatModel(expected), _question(), "answer", DEFAULT_GRADING_SCALE)

    assert captured["state"]["messages"][1].content == "answer"


async def test_grade_answer_blank_text_with_images_still_calls_llm(monkeypatch):
    from aitana.grading.models import ExtractedImage

    expected = Grade(level="almost_there", feedback="graded from the figure")
    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected))

    result = await grade_answer(
        _FakeChatModel(expected),
        _question(include_images=True),
        "",
        DEFAULT_GRADING_SCALE,
        images=[ExtractedImage(mime_type="image/png", data="AAAA")],
    )

    assert result == expected


def test_build_grading_info_sums_tokens_and_keeps_provider_specific_extras():
    """Standard usage counts plus whatever token sub-counts/response metadata
    a provider sends (here: OpenRouter-style cost, OpenAI-style service tier,
    cache/reasoning details) end up in the dict; per-request ids don't."""
    messages = [
        AIMessage(
            content="",
            tool_calls=[{"name": "python_sandbox", "args": {"code": "1"}, "id": "c1"}],
            usage_metadata={
                "input_tokens": 10,
                "output_tokens": 5,
                "total_tokens": 15,
                "input_token_details": {"cache_read": 4},
            },
            response_metadata={"cost": 0.001, "id": "gen-1"},
        ),
        AIMessage(
            content="Final.",
            usage_metadata={
                "input_tokens": 20,
                "output_tokens": 8,
                "total_tokens": 28,
                "output_token_details": {"reasoning": 3},
            },
            response_metadata={
                "cost": 0.002,
                "id": "gen-2",
                "model_name": "gpt-4o-mini-2024-07-18",
                "finish_reason": "stop",
                "service_tier": "default",
                "token_usage": {"nested": "dicts are skipped"},
            },
        ),
    ]
    info = grading.build_grading_info(
        provider="openrouter",
        model="gpt-4o-mini",
        question=_question(needs_python_sandbox=True, include_outputs=True),
        messages=messages,
        elapsed_seconds=1.23456,
        blank_short_circuit=False,
        reasoning_effort="low",
    )
    assert info["provider"] == "openrouter"
    assert info["model"] == "gpt-4o-mini"
    assert info["model_reported"] == "gpt-4o-mini-2024-07-18"
    assert info["elapsed_seconds"] == 1.235
    assert info["llm_calls"] == 2
    assert info["tool_calls"] == 1
    assert info["reasoning_effort"] == "low"
    assert info["features"] == ["python_sandbox", "cell_outputs"]
    assert info["tokens"] == {"input": 30, "output": 13, "total": 43, "cache_read": 4, "reasoning": 3}
    assert info["cost"] == pytest.approx(0.003)
    assert info["provider_details"] == {"finish_reason": "stop", "service_tier": "default"}
    assert "graded_at" in info
    assert "blank_short_circuit" not in info


def test_build_grading_info_is_sparse_when_provider_reports_nothing():
    info = grading.build_grading_info(
        provider="ollama",
        model="llama3",
        question=_question(),
        messages=[AIMessage(content="ok")],
        elapsed_seconds=0.5,
        blank_short_circuit=False,
    )
    assert set(info) == {"provider", "model", "graded_at", "elapsed_seconds", "llm_calls", "reasoning_effort"}
    assert info["reasoning_effort"] is None


async def test_grade_answer_trace_carries_grading_info(monkeypatch):
    expected = Grade(level="solid", feedback="ok")
    monkeypatch.setattr(grading, "create_agent", _fake_create_agent(expected))
    captured: list[GradeTrace] = []
    await grade_answer(
        _FakeChatModel(expected),
        _question(),
        "answer",
        DEFAULT_GRADING_SCALE,
        provider="openai",
        model="gpt-4o-mini",
        reasoning_effort="high",
        on_trace=captured.append,
    )
    info = captured[0].info
    assert info["provider"] == "openai"
    assert info["reasoning_effort"] == "high"
    assert info["llm_calls"] == 0  # the fake agent returns no messages
