"""LLM-assisted segmentation of a generic document submission.

Given the Markdown a PDF was converted to (`extraction/generic_document.py`) and
a rubric's questions, ask an LLM which lines hold each answer. The
result is only a suggestion: the submission still waits for a professor to
review it in the segmentation editor before anything is graded.

The document is sent with every line numbered (`number_lines`) -- the same
1-based line numbers segments are stored in, so the answer needs no fuzzy
text matching to map back. The LLM always gives both a start and an end
line, and is steered to leave the question statement / heading out of the
answer when the answer can be cleanly told apart from it (so it isn't
graded as part of the answer). The sanitizer guarantees an explicit end on
every placed segment. The professor can refine either.
"""

from __future__ import annotations

import logging
import time
from typing import Literal

from langchain.agents import create_agent
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field, create_model

from .extraction.generic_document import number_lines
from .models import AnswerSegment, Question

logger = logging.getLogger(__name__)

SYSTEM_PROMPT_TEMPLATE = """\
You are helping a teacher split a student's submission into the answers to
each question of an assignment. The submission was converted from PDF to
Markdown; the user message contains it with every line prefixed by its line
number (`  42| text`). Images were replaced by `[image]`.

For each question below, give the first and the last line (inclusive) of
the student's answer to that question. If the student did not answer a
question at all, use null for both. Answers usually appear in order, but
not always. Two answers must never share a line.

Select only the student's answer itself. Submissions often repeat the
question statement or put a heading before each answer (e.g. "Exercise 3",
"3.", "Answer 3", or the statement copied from the assignment); leave those
lines out: start on the first line after them, and end before the next
question's heading or statement. Only do so when it is clean -- when the
heading or statement sits on its own lines, clearly separate from the
answer. If the answer begins on the same line as its heading, or the
statement and the answer are interleaved, include those lines rather than
cutting the answer.

Likewise leave out content after the answer that belongs to no answer --
e.g. unrelated notes, a cover/annex section, or the rest of the document
after the last answer. Otherwise an answer ends on the line before the
next answer's heading (or the next answer) starts.

# Questions
{questions}
"""


def _describe_question(q: Question) -> str:
    parts = [f"## id: {q.id}", f"Title: {q.title}"]
    if q.field:
        parts.append(f"Label in the document: {q.field}")
    parts.append(f"Statement: {q.question.strip()}")
    return "\n".join(parts)


def build_system_prompt(questions: list[Question]) -> str:
    return SYSTEM_PROMPT_TEMPLATE.format(questions="\n\n".join(_describe_question(q) for q in questions))


def segmentation_schema(questions: list[Question]) -> type[BaseModel]:
    """One-off structured-output schema constraining `question_id` to this
    rubric's ids -- same per-call trick as `grade_schema_for_scale`. Both
    lines are required fields (nullable only for "not answered"), so the
    model always states an end."""
    ids = tuple(q.id for q in questions)
    item = create_model(
        "AnswerStart",
        question_id=(Literal[ids], Field(description="One of the question ids.")),
        start_line=(int | None, Field(description="Line where the answer starts, or null if not answered.")),
        end_line=(
            int | None,
            Field(description="Last line of the answer (inclusive), or null if not answered."),
        ),
    )
    return create_model(
        "Segmentation",
        answers=(list[item], Field(description="One entry per question.")),  # type: ignore[valid-type]
    )


async def suggest_segments(chat_model: BaseChatModel, markdown: str, questions: list[Question]) -> list[AnswerSegment]:
    """Ask the LLM where each answer starts and ends.
    Sanitizes the result instead of trusting it: out-of-range start lines and
    a start line claimed twice become `None` for the later question. Every
    placed segment gets an explicit end: a missing end, or one before its
    start, past the document or reaching into the next answer, becomes the
    line before the next answer's start (or the last line). Every question
    gets exactly one segment -- so the suggestion always passes
    `validate_segments`."""
    line_count = len(markdown.split("\n"))
    agent = create_agent(model=chat_model, tools=[], response_format=segmentation_schema(questions))
    start = time.perf_counter()
    result = await agent.ainvoke(
        {
            "messages": [
                SystemMessage(content=build_system_prompt(questions)),
                HumanMessage(content=number_lines(markdown)),
            ]
        }
    )
    raw = result["structured_response"]
    logger.info("Segmentation suggested in %.2fs", time.perf_counter() - start)

    by_id: dict[str, tuple[int | None, int | None]] = {}
    for answer in raw.answers:
        by_id.setdefault(answer.question_id, (answer.start_line, getattr(answer, "end_line", None)))

    used: set[int] = set()
    starts: dict[str, int | None] = {}
    for q in questions:
        line = by_id.get(q.id, (None, None))[0]
        if line is not None and (not 1 <= line <= line_count or line in used):
            logger.info("Segmentation: discarding line %s suggested for %s", line, q.id)
            line = None
        if line is not None:
            used.add(line)
        starts[q.id] = line

    placed = sorted(line for line in starts.values() if line is not None)
    segments: list[AnswerSegment] = []
    for q in questions:
        start_line = starts[q.id]
        end_line = None
        if start_line is not None:
            last_possible = next((s for s in placed if s > start_line), line_count + 1) - 1
            end_line = by_id.get(q.id, (None, None))[1]
            if end_line is None or not start_line <= end_line <= last_possible:
                logger.info("Segmentation: replacing end line %s suggested for %s by %s", end_line, q.id, last_possible)
                end_line = last_possible
        segments.append(AnswerSegment(question_id=q.id, start_line=start_line, end_line=end_line))
    return segments
