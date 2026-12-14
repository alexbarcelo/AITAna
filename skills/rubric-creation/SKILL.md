---
name: rubric-creation
description: Write AITAna grading rubrics as YAML files -- turn a lab guide, exam, notebook template or list of questions into a rubric the AITAna API accepts (questions, grading criteria, expected points, grading scale, weights, submission format), then upload or update it. Use when asked to create, draft, convert, review or fix an AITAna rubric or a `*_questions.yaml` file.
---

# Writing AITAna rubrics

AITAna grades student submissions (PDF forms, Jupyter notebooks, or generic
PDF/`.docx`/`.md`/`.txt` documents) question by question with an LLM. A **rubric** is one
lab or exam: the list of questions plus everything the LLM needs to grade
each answer. The usual way to author one is a YAML file, uploaded through the
web UI ("Rubrics" -> "Upload YAML") or the API.

The LLM grading an answer **never sees the lab guide, the exam PDF or the
notebook** -- only what is written in the rubric, plus the student's
extracted answer. Write every question so that a grader with no other
context could grade it correctly.

## Workflow

1. **Collect the source material**: the lab guide / exam statement, the
   template the students fill in, and solutions if any.
2. **Pick the `format`** (see "Submission formats") -- it decides what each
   question's `id`/`field` must match in the student's file. It is hard to
   change later: once a rubric has submissions, changing `format` is refused.
3. **Ask the user** for what the material doesn't say: the course slug, the
   edition (only if the rubric is specific to one term, e.g. an exam), the
   grading scale if the default doesn't fit, and question weights.
4. **Write the YAML** (shape below), one file per lab/exam, named
   `<something>_questions.yaml` (the slug defaults to the file name minus
   `_questions`).
5. **Check it against the rules** in "Validation rules" before handing it
   over; every violation is a `422` on upload.
6. **Upload** it (see "Uploading and updating"), then suggest trying a few
   sample answers with the rubric page's **"Test this question"** panel,
   which grades one answer with the real prompt and stores nothing.

## Full shape

Every key, with its default. Only `questions` (and, per question, `id`,
`title`, `question` and `rubric`) are required, plus a course given one way
or another.

```yaml
title: Containers lab          # display title; default: the slug, title-cased
slug: containers               # stable id; default: file name minus "_questions", slugified
course_slug: bdm               # existing course (or pass course_id on upload) -- required one way or the other
edition_slug: "2026_27"        # optional, existing edition -- QUOTE it (see pitfalls)
format: pdf_form               # pdf_form (default) | notebook | generic_document
grading_scale:                 # optional; this is the default scale
  - {id: not_attempted, score: 0, description: Blank, off-topic, or shows no understanding of the question.}
  - {id: some_effort,   score: 1, description: On-topic but misses most key points or has major misconceptions.}
  - {id: almost_there,  score: 2, description: Covers most key points with minor gaps or imprecision.}
  - {id: solid,         score: 3, description: Covers the key points correctly and shows clear understanding.}
context: |                     # optional: background shared by every question
  What the whole lab/exam is about (setup, dataset, tools in use...).
general_feedback_instructions: |   # optional: enables one submission-wide feedback text
  Two or three sentences: overall result, main strength, the one thing to review first.
question_feedback: true        # optional, default true: false = no per-question feedback for students (exams)
general_feedback: true         # optional, default true: false = no general feedback at all
questions:
  - id: answer1                # unique id; also the default answer slot name
    field: answer1             # optional: answer slot name, if different from id
    title: Network isolation   # short UI label -- NOT sent to the LLM
    weight: 1                  # optional, default 1, >= 0
    question: |                # the task exactly as posed to the student
      Explain why the two containers cannot reach each other.
    context: |                 # optional: state of the student's environment at this point
      Both containers were started with `docker run` on the default bridge network...
    rubric: |                  # how to judge an answer
      A good answer ... Common misconceptions: ...
    model_answer: |            # optional: only for questions with a canonical answer
      The exact command / explanation.
    expected_points:           # optional list (default empty), but almost always worth writing
      - Independently checkable claim 1
      - Independently checkable claim 2
    needs_python_sandbox: false  # optional: give the grader a Python sandbox tool
    include_outputs: false       # optional, notebook only: grade the cells' text outputs too
    include_images: false        # optional, notebook/generic_document only: send figures to the LLM
```

## Top-level keys

- **`title`** -- display title. Default: the slug with `_` -> space, title-cased.
- **`slug`** -- the rubric's stable identifier, unique across all rubrics.
  Resolution order: the `slug` upload form field, this key, then the file
  name with `_questions` stripped, slugified (lowercase, non-alphanumerics
  -> `_`). When *updating* a rubric, it defaults to the rubric's current slug
  instead of the file name.
- **`course_slug`** -- an existing course's slug. A `course_id` form field on
  upload takes precedence. **A rubric always belongs to a course**: without
  either, upload fails. Courses are created in the UI ("Courses") first.
- **`edition_slug`** -- optional, an existing edition (a term, e.g. "2026/27"
  -> slug `2026_27`). Editions are global, not per course. Set it for
  something specific to one term (an exam); leave it out for something
  reused across years (a lab) -- the uploader then picks the edition per
  submission. `edition_id` form field takes precedence.
- **`format`** -- see "Submission formats". A `format` form field takes
  precedence.
- **`grading_scale`** -- see "Grading scale".
- **`context`** -- rubric-wide background sent with *every* question's
  grading prompt (as `# Assignment context`), and to the general feedback.
  Put what all questions share here (the scenario, the dataset, the tools)
  instead of repeating it per question.
- **`general_feedback_instructions`** -- when set, after all questions are
  graded one more LLM call writes a short submission-wide "general feedback"
  following these instructions. That call sees the rubric `context`, the
  grading scale and each question's title, level and internal teacher feedback -- **not** the
  student-facing feedback, the student's answers and not per-question `context`. Omit it for no general
  feedback. It is written only if `general_feedback` is not `false`.
- **`question_feedback`** / **`general_feedback`** -- booleans, default `true`.
  Set `question_feedback: false` for an exam where students must get no
  feedback text: the grading LLM then writes only an internal teacher
  feedback (mistakes, misalignments, inaccuracies; never shown to students,
  and what the decision model reads), and the feedback report shows levels
  only. `general_feedback: false` switches the general feedback off even when
  instructions are set.

## Question keys

- **`id`** (required) -- unique within the rubric. Convention: `answer1`,
  `answer2`, ... in the order of the questions in the statement. Also the
  answer slot name unless `field` is set.
- **`field`** -- where the answer lives in the student's file, only when it
  differs from `id`; meaning depends on `format` (see below).
- **`title`** (required) -- short label for lists and headers. Never sent to
  the LLM.
- **`question`** (required) -- the task exactly as the student was asked it.
  Task only, no grading criteria.
- **`context`** -- what the student's environment looks like at this point
  (for a lab: earlier steps already run, files that exist, variables
  defined), so the question makes sense without the lab guide.
- **`rubric`** (required) -- how to judge an answer: what a correct answer
  contains, what partial credit looks like, common mistakes and which level
  they deserve. Criteria only, never the task itself.
- **`expected_points`** -- a list of independently checkable claims a good
  answer covers. The LLM checks them point by point.
- **`model_answer`** -- a worked/reference answer, **only** when there is a
  canonical one (a command, a value, a short piece of code). Leave it out
  for open-ended questions: it would push the grader toward one phrasing.
- **`weight`** -- multiplies the question's level score in the submission's
  score. Default 1, must be `>= 0`; `0` = graded and given feedback but not
  counted. At least one question must weigh more than 0. Never sent to the
  LLM.
- **`needs_python_sandbox`** -- gives the grading LLM a sandboxed Python tool
  (Pyodide) for this question, to check a computation or a claimed output.
  Slower; use only where running code genuinely helps.
- **`include_outputs`** -- `notebook` only: the answer sent to the LLM
  includes each cell's text output (printed values, errors), so the grader
  judges what the code actually produced.
- **`include_images`** -- `notebook` and `generic_document` only: images in
  the answer (plots, diagrams) are attached to the grading call. Needs a
  vision-capable model. Write the `rubric` in terms of what the figure must
  show.

## Submission formats

| `format` | Student uploads | What `id`/`field` must match |
|---|---|---|
| `pdf_form` (default) | A PDF with fillable AcroForm text fields | The text field's name (e.g. `answer1`) |
| `notebook` | A `.ipynb` file (nbformat v4) | The `aitana.id` metadata of the answer cell(s) |
| `generic_document` | Any PDF without form fields, a `.docx`, or a `.md`/`.txt` text file | Nothing in the file: optional hint (e.g. `field: "Exercise 3"`) |

- **`pdf_form`**: make sure every question's slot matches a field name in the
  form template exactly; a mismatch extracts as a blank answer.
- **`notebook`**: in the template, each answer cell carries the cell tag
  `aitana:answer` (Jupyter's "Cell Tags" UI) plus the cell metadata
  `"aitana": {"id": "answer1"}` ("Advanced Tools" metadata editor). Several cells with
  the same id are joined in order. Optionally also tag the (locked,
  `editable: false`) cell *stating* each question with `aitana:question` and
  the same `aitana.id`: every editable cell after it, up to the next locked
  cell, then counts as that question's answer even if the student deleted
  the tagged cell or added scratch cells. A cell left as just `...` counts as
  blank.
- **`generic_document`**: nothing in the file says where each answer is. After
  upload, a professor marks each answer's span (optionally helped by an LLM
  suggestion) before grading. Set `field` to the label the question has in
  the student's document ("Exercise 3", "Q2b") when it differs from `id` --
  it helps the suggestion.

## Grading scale

A list of levels `{id, description, score}`:

- `id` -- what the LLM answers with and what a grade stores (use
  `snake_case`).
- `description` -- shown verbatim to the LLM; it picks a level by its
  description, so make each one distinguishable. The final level is then
  decided by a separate decision model, which sees the question material,
  the student's answer and the LLM's internal teacher feedback (not its level,
  not the student-facing feedback), and
  chooses among the levels **by these descriptions alone** -- vague or
  overlapping descriptions directly make the final grade less reliable.
- `score` -- a number, used for ordering and the submission's score. **Never
  sent to the LLM.** Any value (negative, fractional, nonlinear like
  0/1/2/5).

Rules: at least one level, unique ids, and **exactly one level with
`score: 0`** -- that level is what a blank answer gets, without an LLM call.
Levels are ranked by score, not list order; still write them worst to best.

A submission's score = sum over questions of `weight x level score`, divided
by the best possible (every question at the top level).

Refer to the scale's level ids inside a question's `rubric` when a mistake
should cap the grade ("No figure at all: at most `some_effort`").

## Validation rules (each violation = `422`)

- Top level is a mapping with a `questions` list.
- A course: `course_slug:` or the `course_id` form field; an unknown
  `course_slug`/`edition_slug` is a `404`.
- `slug`, `course_slug`, `edition_slug` must be strings; `context` and
  `general_feedback_instructions` must be strings; `question_feedback` and
  `general_feedback` must be booleans.
- `format` is one of `pdf_form`, `notebook`, `generic_document`.
- Grading scale: >= 1 level, unique ids, exactly one level scoring 0. The
  old `{level_id: description}` mapping is not accepted.
- Each question has `id`, `title`, `question`, `rubric`.
- `weight >= 0` and finite; at least one question with `weight > 0`.
- `include_outputs` only with `format: notebook`; `include_images` only with
  `notebook` or `generic_document`.
- On create, the slug must not already be used by another rubric (`409`).

## Writing good rubric content

- **Self-contained.** The grader only sees: rubric `context`, `question`,
  question `context`, `rubric`, `model_answer`, `expected_points`, the
  grading scale descriptions, and the student's answer. Anything the
  student had (the lab guide, earlier steps, a dataset's columns) that is
  needed to judge the answer must be in `context`.
- **Keep `question` and `rubric` apart.** `question` = what was asked;
  `rubric` = how to judge it. Don't put criteria in `question` or restate
  the task in `rubric`.
- **Grade reasoning, not just the result.** Say in `rubric` that a correct
  answer must explain *why*, when that's what the exercise is about.
- **Name the common mistakes** and the level each deserves, most serious
  first. This is what makes grades consistent across students.
- **`expected_points` are claims, not prose**: short, independently
  checkable ("Uses a named volume, not a bind mount"), not a paraphrase of
  `rubric`.
- Put shared background in the top-level `context` once, not in every
  question.
- When converting a LaTeX/Markdown lab guide, keep one question per answer
  slot, in order, with `id`s matching the template's slots.

## Pitfalls

- **Quote slugs that look like numbers.** YAML reads unquoted `2026_27` as
  the integer `202627`; write `edition_slug: "2026_27"`.
- Use `|` block scalars for multi-line text (code, commands, lists inside
  `rubric`), so colons and `#` don't break the YAML.
- `title` is never seen by the LLM: don't put information only there.
- Changing `format` after submissions exist is refused (`409`).
- Re-uploading a file to update a rubric **ignores** `course_slug:` and
  `edition_slug:` -- updating never moves a rubric to another course or
  edition.

## Uploading and updating

In the web UI: "Rubrics" -> create -> "Upload YAML" (pick the course, and
the edition if any, in the form); to update, open the rubric -> "Edit" ->
upload the new version.

With the API (`$AITANA` is the API base URL: e.g. `http://localhost:8080` in
development, `https://<host>/api` behind the production frontend):

```bash
# look up ids/slugs
curl "$AITANA/courses"
curl "$AITANA/editions"

# create (course from the form field, or from course_slug: in the YAML)
curl -X POST "$AITANA/rubrics/upload" \
  -F "course_id=<course id>" -F "yaml_file=@containers_questions.yaml"

# update an existing rubric in place (replaces title/format/scale/context/questions)
curl -X PUT "$AITANA/rubrics/<rubric id>/upload" -F "yaml_file=@containers_questions.yaml"

# try one answer against a question, nothing stored
curl -X POST "$AITANA/rubrics/<rubric id>/test-answer" -H 'Content-Type: application/json' \
  -d '{"question_id": "answer1", "answer": "A sample student answer"}'
```

A `422` response's `detail` names the failing rule; fix the file and retry.

## Example

See [examples/notebook_questions.yaml](examples/notebook_questions.yaml) for
a complete `notebook` rubric using outputs, figures, a model answer and a
custom-weighted question, and
[examples/lab_questions.yaml](examples/lab_questions.yaml) for a `pdf_form`
lab with shared context and general feedback.
