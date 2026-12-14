"""Standalone HTML export of a graded submission's feedback.

Produces one self-contained `.html` file per submission -- everything (CSS,
markup) inlined into the single file, no external stylesheet/font/CDN
reference, so it still renders correctly with no internet connection once
downloaded (e.g. handed back to a student, or re-uploaded into an LMS as
per-submission feedback -- see `GET /batches/{id}/feedback.zip` for the batch
case). Mirrors the ordinal grade-color ramp `GradeBadge`/`GradingGrid` use
in the web UI (`frontend/src/lib/gradeColor.ts`) so the export reads
consistently with what grading this submission in the app looks like.

Cell outputs are part of the answer: text outputs are already inside
`student_answer` (`Question.include_outputs`), and the figures sent to the
LLM (`Question.include_images`) are re-extracted from the stored file
(`load_answer_images`) and embedded as `data:` URIs, so the file stays
self-contained.
"""

from __future__ import annotations

import csv
import html
import io
import logging
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import Course, Rubric, Submission
from ..grading.models import ExtractedImage, GradingLevel, ordered_levels
from ..grading.scoring import Score, weighted_score
from ..worker.tasks import extract_submission_file

logger = logging.getLogger(__name__)

# Same 9-step, one-hue ramp as frontend/src/lib/gradeColor.ts's ORDINAL_STEPS
# -- keep the two in sync if that ramp ever changes.
_ORDINAL_STEPS: list[tuple[str, str]] = [
    ("#86b6ef", "black"),
    ("#6da7ec", "black"),
    ("#5598e7", "black"),
    ("#3987e5", "black"),
    ("#256abf", "white"),
    ("#1c5cab", "white"),
    ("#184f95", "white"),
    ("#104281", "white"),
    ("#0d366b", "white"),
]


def _grade_color(level: str, scale: list[GradingLevel]) -> tuple[str, str] | None:
    """Ordinal color by the level's rank in the scale (lowest score =
    lightest), same rule as the web UI."""
    levels = [lvl.id for lvl in ordered_levels(scale)]
    if level not in levels:
        return None
    count = len(levels)
    fraction = levels.index(level) / (count - 1) if count > 1 else 1
    return _ORDINAL_STEPS[round(fraction * (len(_ORDINAL_STEPS) - 1))]


def _prettify_level(level: str) -> str:
    words = re.sub(r"[_-]+", " ", level).strip()
    return re.sub(r"\b\w", lambda m: m.group().upper(), words)


_STYLE = """
  * { box-sizing: border-box; }
  body { margin: 0; padding: 2rem 1rem; background: #f8fafc; color: #0f172a;
         font-family: system-ui, "Segoe UI", Roboto, sans-serif; }
  .page { max-width: 720px; margin: 0 auto; }
  header { margin-bottom: 1.5rem; }
  h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 .25rem; }
  .meta { font-size: .875rem; color: #64748b; margin: 0; }
  .notice { border-radius: .375rem; padding: .5rem .75rem; font-size: .875rem; margin: 0 0 1rem; }
  .notice.progress { background: #fffbeb; color: #92400e; }
  .notice.failed { background: #fef2f2; color: #991b1b; }
  .question { background: #fff; border: 1px solid #e2e8f0; border-radius: .5rem;
              padding: 1rem; margin-bottom: 1rem; }
  .question-header { display: flex; align-items: center; justify-content: space-between;
                      gap: .75rem; margin-bottom: .5rem; }
  .question-header h2 { font-size: 1rem; font-weight: 500; margin: 0; }
  .badge { display: inline-block; border-radius: 999px; padding: .125rem .625rem;
           font-size: .75rem; font-weight: 500; white-space: nowrap; }
  .question-text { white-space: pre-wrap; font-size: .875rem; color: #334155; margin: 0 0 .75rem; }
  .label { font-size: .75rem; font-weight: 500; text-transform: uppercase; color: #94a3b8;
           margin: 0 0 .25rem; }
  .answer { white-space: pre-wrap; background: #f8fafc; border-radius: .375rem;
            padding: .75rem; font-size: .875rem; color: #334155; margin: 0 0 .75rem; }
  .figures { display: flex; flex-wrap: wrap; gap: .5rem; margin: 0 0 .75rem; }
  .figures img { max-width: 100%; border: 1px solid #e2e8f0; border-radius: .375rem; background: #fff; }
  .feedback { font-size: .875rem; color: #475569; margin: 0; }
  .general-feedback { background: #fff; border: 1px solid #cbd5e1; border-left: 4px solid #256abf;
              border-radius: .5rem; padding: 1rem; margin-bottom: 1.5rem; }
  .general-feedback h2 { font-size: 1rem; font-weight: 600; margin: 0 0 .5rem; }
  .general-feedback p { white-space: pre-wrap; font-size: .875rem; color: #334155; margin: 0; }
  .muted { color: #94a3b8; }
  footer { margin-top: 2rem; font-size: .75rem; color: #94a3b8; }
"""


def load_answer_images(submission: Submission) -> dict[str, list[ExtractedImage]]:
    """`{question_id: images}` for every answer whose question currently has
    `include_images` set. Keyed off the rubric, not the stored
    `AnsweredQuestion.image_count`: that's a grading-time snapshot, 0 for an
    answer graded before the toggle was turned on. Downloads and re-extracts
    the stored file only when there's at least one such question; on
    failure, logs and returns `{}` so the export still works, just without
    figures."""
    answered = {a.question_id for a in submission.answers}
    wanted = {q.id for q in submission.rubric.questions if q.include_images and q.id in answered}
    if not wanted:
        return {}
    try:
        extracted = extract_submission_file(submission)
    except Exception:  # noqa: BLE001 -- a missing figure must not break the export
        logger.exception("Could not re-extract images for submission %s", submission.id)
        return {}
    return {q.id: extracted.images.get(q.answer_key, []) for q in submission.rubric.questions if q.id in wanted}


def _figures_html(images: list[ExtractedImage]) -> str:
    if not images:
        return ""
    tags = "".join(
        f'<img src="data:{html.escape(image.mime_type)};base64,{html.escape(image.data)}" alt="Figure {n}">'
        for n, image in enumerate(images, start=1)
    )
    return f'<div class="figures">{tags}</div>'


async def course_name(session: AsyncSession, rubric: Rubric) -> str:
    """`rubric`'s course name, for the export header."""
    return await session.scalar(select(Course.name).where(Course.id == rubric.course_id))


def render_feedback_html(
    submission: Submission,
    images: dict[str, list[ExtractedImage]] | None = None,
    *,
    course: str | None = None,
) -> str:
    """Render `submission`'s graded answers as a standalone HTML page.

    `images` (`{question_id: [...]}`, see `load_answer_images`) are embedded
    under their answer; omit it for a text-only export. `course` (see
    `course_name`) is shown next to the edition in the header when given.

    `submission.rubric`/`.student`/`.edition` must already be loaded
    (`SUBMISSION_LOADS`, as every submissions/batches endpoint does) -- this
    never queries anything itself.
    """
    rubric = submission.rubric
    identifier = submission.display_name
    if submission.student:
        secondary = submission.student.student_id
    elif submission.label:
        secondary = ""  # the label is already the heading
    else:
        secondary = submission.batch_internal_id or "unmatched"

    notice = ""
    if submission.status in ("pending", "extracting", "grading"):
        notice = '<p class="notice progress">Grading is still in progress -- this export reflects the current, possibly partial, state.</p>'
    elif submission.status == "failed":
        notice = f'<p class="notice failed">Grading failed{": " + html.escape(submission.error) if submission.error else ""}.</p>'

    questions_by_id = {q.id: q for q in rubric.questions}
    sections: list[str] = []
    for answer in submission.answers:
        question = questions_by_id.get(answer.question_id)
        title = question.title if question else answer.question_id

        badge = ""
        feedback = ""
        # The TA's manual override, if any, is what the student gets -- see
        # AnsweredQuestion.effective_grade.
        grade = answer.effective_grade
        if grade:
            color = _grade_color(grade.level, rubric.grading_scale)
            if color:
                hex_color, text = color
                style = f"background:{hex_color};color:{'#ffffff' if text == 'white' else '#0b0b0b'};"
            else:
                style = "background:#f1f5f9;color:#475569;"
            badge = f'<span class="badge" style="{style}">{html.escape(_prettify_level(grade.level))}</span>'
            # Student-facing text only, and only when there is some (a rubric
            # may give none); never `teacher_feedback`.
            if grade.feedback:
                feedback = f'<p class="label">Feedback:</p><p class="feedback">{html.escape(grade.feedback)}</p>'

        answer_text = (
            html.escape(answer.student_answer)
            if answer.student_answer
            else '<span class="muted">No answer provided.</span>'
        )
        sections.append(
            f"""
        <section class="question">
          <div class="question-header">
            <h2>{html.escape(title)}</h2>
            {badge}
          </div>
          {f'<p class="question-text">{html.escape(question.question)}</p>' if question else ""}
          <p class="label">Answer:</p>
          <p class="answer">{answer_text}</p>
          {_figures_html((images or {}).get(answer.question_id, []))}
          {feedback}
        </section>"""
        )

    general_feedback = ""
    # The TA's override, if any (Submission.effective_general_feedback).
    if (feedback_text := submission.effective_general_feedback) is not None:
        general_feedback = (
            f'<section class="general-feedback"><h2>General feedback</h2><p>{html.escape(feedback_text)}</p></section>'
        )

    if not sections and submission.status not in ("pending", "extracting", "grading"):
        sections.append('<p class="muted">No answers extracted yet.</p>')

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{html.escape(identifier)} &middot; {html.escape(rubric.title)}</title>
<style>{_STYLE}</style>
</head>
<body>
<div class="page">
  <header>
    <h1>{html.escape(identifier)} &middot; {html.escape(rubric.title)}</h1>
    <p class="meta">{" &middot; ".join(html.escape(part) for part in (secondary, course, submission.edition.name) if part)}</p>
  </header>
  {notice}
  {general_feedback}
  {"".join(sections)}
  <footer>Exported from AITAna.</footer>
</div>
</body>
</html>
"""


def feedback_filename(submission: Submission) -> str:
    return f"{submission.file_identifier}_{submission.rubric.slug}_feedback.html"


# Header names follow Moodle's own user-field labels (as in its roster export,
# see `students.py`'s Atenea import), so its gradebook CSV import can map
# "ID number" (or "Username"/"Email address") to the user without renaming.
GENERAL_FEEDBACK_CSV_HEADER = (
    "ID number",
    "Full name",
    "Username",
    "Email address",
    "Score",
    "Raw score",
    "General feedback",
)


def _format_number(value: float | None) -> str:
    """Up to two decimals, no trailing zeros, `.` as separator: `85`, `72.5`."""
    if value is None:
        return ""
    return f"{round(value, 2):.2f}".rstrip("0").rstrip(".")


def submission_score(rubric: Rubric, submission: Submission) -> Score:
    levels = {a.question_id: (a.effective_grade.level if a.effective_grade else None) for a in submission.answers}
    return weighted_score(rubric.questions, levels, rubric.grading_scale)


def render_general_feedback_csv(rubric: Rubric, submissions: list[Submission]) -> str:
    """One row per submission of `rubric`, sorted by name; needs `student`
    loaded. `Score` is the weighted score in % of the maximum, `Raw score`
    the sum of weight x level score (grading/scoring.py); both are blank
    until every question that counts is graded, so an unfinished grading is
    never imported as a grade. `General feedback` is the effective one (TA
    override, else the LLM's), blank if there is none. A submission with no
    roster student (labelled, or unmatched batch item) gets its label/folder
    as the name and the user columns blank. Starts with a UTF-8 BOM so
    spreadsheet apps detect the encoding; Moodle strips it on import.
    Multi-line feedback stays in one quoted cell."""
    out = io.StringIO()
    out.write("\ufeff")
    writer = csv.writer(out)
    writer.writerow(GENERAL_FEEDBACK_CSV_HEADER)
    for submission in sorted(submissions, key=lambda s: (s.display_name.casefold(), s.id)):
        student = submission.student
        score = submission_score(rubric, submission)
        writer.writerow(
            (
                student.student_id if student else "",
                submission.display_name,
                (student.username or "") if student else "",
                (student.email or "") if student else "",
                _format_number(score.percent) if score.complete else "",
                _format_number(score.raw) if score.complete else "",
                submission.effective_general_feedback or "",
            )
        )
    return out.getvalue()
