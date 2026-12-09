'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  errorMessage,
  useCourses,
  useCreateRubric,
  useEditions,
  useUpdateRubric,
  useUpdateRubricYaml,
  useUploadRubricYaml,
} from '../api/hooks'
import { GRADING_SCALE_PRESETS } from '../api/gradingScalePresets'
import { FORMAT_FILE_INFO, IMAGE_FORMATS, OUTPUT_FORMATS, SEGMENTED_FORMATS } from '../api/types'
import type { GradingScale, Question, Rubric, SubmissionFormat } from '../api/types'
import { gradingScaleProblem } from '../lib/gradingScale'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import Field, { NONE } from './Field'

const FORMAT_OPTIONS = Object.keys(FORMAT_FILE_INFO) as SubmissionFormat[]

// `score` is kept as the input's text while editing (so "-", "" or "1." can
// be typed), parsed by `rowsToScale`.
type GradingScaleRow = { id: string; description: string; score: string }

function scaleToRows(scale: GradingScale): GradingScaleRow[] {
  return scale.map((level) => ({ id: level.id, description: level.description, score: String(level.score) }))
}

function rowsToScale(rows: GradingScaleRow[]): GradingScale {
  return rows.map((row) => ({
    id: row.id.trim(),
    description: row.description,
    score: row.score.trim() === '' ? Number.NaN : Number(row.score),
  }))
}

/**
 * Free-form editor for a rubric's grading_scale: id/description/score rows,
 * seeded from a quick-pick preset (GRADING_SCALE_PRESETS) but fully
 * editable from there. Exactly one level must score 0: the level a blank
 * answer gets without asking the LLM. Levels rank by score, so row order
 * doesn't matter.
 */
function GradingScaleEditor({
  rows,
  onChange,
}: {
  rows: GradingScaleRow[]
  onChange: (rows: GradingScaleRow[]) => void
}) {
  function updateRow(index: number, patch: Partial<GradingScaleRow>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }
  const problem = gradingScaleProblem(rowsToScale(rows))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Grading levels</CardTitle>
        <CardDescription>
          The LLM assigns exactly one level per answer, judged by its description (scores never reach the LLM). The
          level scored 0 is what a blank answer gets.
        </CardDescription>
        <CardAction>
          <Select
            value=""
            onValueChange={(label) => {
              const preset = GRADING_SCALE_PRESETS.find((p) => p.label === label)
              if (preset) onChange(scaleToRows(preset.scale))
            }}
          >
            <SelectTrigger size="sm">
              <SelectValue placeholder="Load a preset..." />
            </SelectTrigger>
            <SelectContent align="end">
              {GRADING_SCALE_PRESETS.map((preset) => (
                <SelectItem key={preset.label} value={preset.label}>
                  {preset.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="hidden gap-2 text-xs font-medium text-muted-foreground sm:flex">
          <span className="w-40">Level id</span>
          <span className="w-24">Score</span>
          <span className="flex-1">Description shown to the LLM</span>
          <span className="w-9" />
        </div>
        {rows.map((row, i) => (
          <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              required
              aria-label="Level id"
              placeholder="e.g. solid"
              value={row.id}
              onChange={(e) => updateRow(i, { id: e.target.value })}
              className="w-40 font-mono"
            />
            <Input
              required
              aria-label="Score"
              type="number"
              step="any"
              placeholder="score"
              value={row.score}
              onChange={(e) => updateRow(i, { score: e.target.value })}
              className="w-24 tabular-nums"
            />
            <Input
              required
              aria-label="Description"
              placeholder="What an answer at this level looks like"
              value={row.description}
              onChange={(e) => updateRow(i, { description: e.target.value })}
              className="min-w-48 flex-1"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove level"
              disabled={rows.length <= 1}
              onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {problem && <p className="text-sm text-warning">{problem}</p>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...rows, { id: '', description: '', score: '' }])}
        >
          <Plus />
          Add level
        </Button>
      </CardContent>
    </Card>
  )
}

function FormatSelect({ value, onChange }: { value: SubmissionFormat; onChange: (format: SubmissionFormat) => void }) {
  return (
    <Field
      label="Submission format"
      hint="The file format submissions are uploaded as. Can't change once the rubric has submissions."
    >
      <Select value={value} onValueChange={(v) => onChange(v as SubmissionFormat)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FORMAT_OPTIONS.map((format) => (
            <SelectItem key={format} value={format}>
              {FORMAT_FILE_INFO[format].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function CourseSelect({
  value,
  onChange,
  disabled,
  optional,
}: {
  value: string
  onChange: (courseId: string) => void
  disabled?: boolean
  /** YAML upload: the file's `course_slug:` may provide it instead. */
  optional?: boolean
}) {
  const { data: courses } = useCourses()
  return (
    <Field
      label={optional ? 'Course (or course_slug in the file)' : 'Course'}
      hint={disabled ? "A rubric's course is fixed after creation." : undefined}
    >
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Select a course" />
        </SelectTrigger>
        <SelectContent>
          {courses?.map((course) => (
            <SelectItem key={course.id} value={String(course.id)}>
              {course.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function EditionSelect({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (editionId: string) => void
  disabled?: boolean
}) {
  // Editions are global (see Edition's doc comment in api/types.ts), so this
  // isn't scoped to whichever course is currently picked.
  const { data: editions } = useEditions()
  return (
    <Field
      label="Edition"
      hint={
        disabled
          ? "A rubric's edition is fixed after creation."
          : 'Leave unset for a rubric reused across editions (e.g. a lab); set it for one unique to a term (an exam).'
      }
    >
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)} disabled={disabled}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No fixed edition (reusable)</SelectItem>
          {editions?.map((edition) => (
            <SelectItem key={edition.id} value={String(edition.id)}>
              {edition.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

type DraftQuestion = {
  id: string
  field: string
  title: string
  question: string
  context: string
  rubric: string
  modelAnswer: string
  expectedPointsText: string
  needsPythonSandbox: boolean
  includeOutputs: boolean
  includeImages: boolean
  /** Kept as typed, so the number input can be cleared while editing. */
  weight: string
}

function emptyQuestion(): DraftQuestion {
  return {
    id: '',
    field: '',
    title: '',
    question: '',
    context: '',
    rubric: '',
    modelAnswer: '',
    expectedPointsText: '',
    needsPythonSandbox: false,
    includeOutputs: false,
    includeImages: false,
    weight: '1',
  }
}

// Outputs/images are only extracted for some formats (the backend rejects
// them for the others), so they're dropped when the format has none.
function toQuestion(q: DraftQuestion, format: SubmissionFormat): Question {
  return {
    id: q.id,
    field: q.field || null,
    title: q.title,
    question: q.question,
    context: q.context || null,
    rubric: q.rubric,
    model_answer: q.modelAnswer || null,
    expected_points: q.expectedPointsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    needs_python_sandbox: q.needsPythonSandbox,
    include_outputs: OUTPUT_FORMATS.includes(format) && q.includeOutputs,
    include_images: IMAGE_FORMATS.includes(format) && q.includeImages,
    weight: Number(q.weight),
  }
}

/** Why these questions' weights would be rejected (mirrors the backend:
 * every weight a number >= 0, at least one above 0), or `null`. */
function weightsProblem(questions: DraftQuestion[]): string | null {
  const weights = questions.map((q) => (q.weight.trim() === '' ? NaN : Number(q.weight)))
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) return 'Every question weight must be a number >= 0.'
  if (!weights.some((w) => w > 0)) return 'At least one question must have a weight above 0.'
  return null
}

function questionToDraft(q: Question): DraftQuestion {
  return {
    id: q.id,
    field: q.field ?? '',
    title: q.title,
    question: q.question,
    context: q.context ?? '',
    rubric: q.rubric,
    modelAnswer: q.model_answer ?? '',
    expectedPointsText: (q.expected_points ?? []).join('\n'),
    needsPythonSandbox: q.needs_python_sandbox,
    includeOutputs: q.include_outputs ?? false,
    includeImages: q.include_images ?? false,
    weight: String(q.weight ?? 1),
  }
}

/**
 * Builds and edits a rubric. Two modes driven by one prop: pass `rubric` to
 * edit it in place (`PUT /rubrics/{id}` or `PUT /rubrics/{id}/upload`,
 * pre-filled from its current values), omit it to create a new one (`POST
 * /rubrics` / `POST /rubrics/upload`) -- see AGENTS.md's "Editing rubrics"
 * for why these are separate endpoints from creation rather than an upsert.
 * Used by the `/rubrics/new` and `/rubrics/[id]/edit` pages; `onDone` gets
 * the saved rubric.
 */
export default function RubricForm({
  rubric,
  onDone,
  onCancel,
}: {
  rubric?: Rubric
  onDone?: (rubric: Rubric) => void
  onCancel?: () => void
}) {
  const isEdit = Boolean(rubric)
  return (
    <Tabs defaultValue={isEdit ? 'manual' : 'upload'} className="space-y-4">
      <TabsList>
        <TabsTrigger value="upload">{isEdit ? 'Upload updated YAML' : 'Upload YAML'}</TabsTrigger>
        <TabsTrigger value="manual">{isEdit ? 'Edit manually' : 'Build manually'}</TabsTrigger>
      </TabsList>
      <TabsContent value="upload">
        <UploadYamlForm rubric={rubric} onDone={onDone} onCancel={onCancel} />
      </TabsContent>
      <TabsContent value="manual">
        <ManualRubricForm rubric={rubric} onDone={onDone} onCancel={onCancel} />
      </TabsContent>
    </Tabs>
  )
}

function FormActions({
  pending,
  label,
  disabled,
  onCancel,
  children,
}: {
  pending: boolean
  label: string
  disabled?: boolean
  onCancel?: () => void
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {children}
      {onCancel && (
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      )}
      <Button type="submit" disabled={pending || disabled}>
        {pending ? 'Saving...' : label}
      </Button>
    </div>
  )
}

const code = (text: string) => <code className="rounded bg-muted px-1 text-xs">{text}</code>

function UploadYamlForm({
  rubric,
  onDone,
  onCancel,
}: {
  rubric?: Rubric
  onDone?: (rubric: Rubric) => void
  onCancel?: () => void
}) {
  const isEdit = Boolean(rubric)
  const uploadRubric = useUploadRubricYaml()
  const updateRubricYaml = useUpdateRubricYaml()
  const pending = uploadRubric.isPending || updateRubricYaml.isPending
  const [file, setFile] = useState<File | null>(null)
  const [slug, setSlug] = useState(rubric?.slug ?? '')
  // Select values are strings; ids are numbers -- converted on submit.
  const [courseId, setCourseId] = useState(rubric ? String(rubric.course.id) : '')
  const [editionId, setEditionId] = useState(rubric?.edition ? String(rubric.edition.id) : '')
  const [format, setFormat] = useState<SubmissionFormat>(rubric?.format ?? 'pdf_form')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return
    const base = {
      file,
      slug: slug || undefined,
      courseId: courseId ? Number(courseId) : undefined,
      editionId: editionId ? Number(editionId) : undefined,
      format,
    }
    const options = {
      onSuccess: (saved: Rubric) => {
        toast.success(isEdit ? 'Rubric updated.' : 'Rubric created.')
        onDone?.(saved)
      },
      onError: (err: unknown) => toast.error(errorMessage(err, isEdit ? 'Update failed.' : 'Upload failed.')),
    }
    if (isEdit) updateRubricYaml.mutate({ rubricId: rubric!.id, ...base }, options)
    else uploadRubric.mutate(base, options)
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{isEdit ? 'Replace from a YAML file' : 'Create from a YAML file'}</CardTitle>
          <CardDescription>
            {isEdit ? (
              <>
                The file&apos;s title, format, grading scale, context and questions replace this rubric&apos;s. Slug,
                course and edition stay as they are ({code('slug:')}, {code('course_slug:')} and {code('edition_slug:')}{' '}
                keys in the file are ignored).
              </>
            ) : (
              <>
                A top-level {code('questions')} list, one entry per question (see the README for the format). The course
                may also come from a {code('course_slug:')} key and the format from a {code('format:')} key; grading
                levels default to the standard 4-level scale unless the file has its own {code('grading_scale:')} list.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="YAML file" htmlFor="rubric-yaml">
            <Input
              id="rubric-yaml"
              required
              type="file"
              accept=".yaml,.yml"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field
              label="Slug"
              htmlFor="rubric-yaml-slug"
              hint={isEdit ? 'Fixed after creation.' : 'Defaults to the filename, or a slug: key in the file.'}
            >
              <Input
                id="rubric-yaml-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                disabled={isEdit}
                className="font-mono"
              />
            </Field>
            <CourseSelect value={courseId} onChange={setCourseId} disabled={isEdit} optional />
            <EditionSelect value={editionId} onChange={setEditionId} disabled={isEdit} />
            <FormatSelect value={format} onChange={setFormat} />
          </div>
          <FormActions
            pending={pending}
            label={isEdit ? 'Upload and replace' : 'Upload'}
            disabled={!file}
            onCancel={onCancel}
          />
        </CardContent>
      </Card>
    </form>
  )
}

function ManualRubricForm({
  rubric,
  onDone,
  onCancel,
}: {
  rubric?: Rubric
  onDone?: (rubric: Rubric) => void
  onCancel?: () => void
}) {
  const isEdit = Boolean(rubric)
  const createRubric = useCreateRubric()
  const updateRubric = useUpdateRubric()
  const pending = createRubric.isPending || updateRubric.isPending
  const [title, setTitle] = useState(rubric?.title ?? '')
  const [slug, setSlug] = useState(rubric?.slug ?? '')
  // Select values are strings; ids are numbers -- converted on submit.
  const [courseId, setCourseId] = useState(rubric ? String(rubric.course.id) : '')
  const [editionId, setEditionId] = useState(rubric?.edition ? String(rubric.edition.id) : '')
  const [format, setFormat] = useState<SubmissionFormat>(rubric?.format ?? 'pdf_form')
  const [gradingScaleRows, setGradingScaleRows] = useState<GradingScaleRow[]>(
    scaleToRows(rubric?.grading_scale ?? GRADING_SCALE_PRESETS[0].scale),
  )
  const [rubricContext, setRubricContext] = useState(rubric?.context ?? '')
  const [generalFeedbackInstructions, setGeneralFeedbackInstructions] = useState(
    rubric?.general_feedback_instructions ?? '',
  )
  const [questions, setQuestions] = useState<DraftQuestion[]>(
    rubric ? rubric.questions.map(questionToDraft) : [emptyQuestion()],
  )

  function updateQuestion(index: number, patch: Partial<DraftQuestion>) {
    setQuestions((qs) => qs.map((q, i) => (i === index ? { ...q, ...patch } : q)))
  }

  const scaleProblem = gradingScaleProblem(rowsToScale(gradingScaleRows))
  const weightProblem = weightsProblem(questions)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!courseId) {
      toast.error('Pick a course.')
      return
    }
    const body = {
      title,
      slug: slug || undefined,
      course_id: Number(courseId),
      edition_id: editionId ? Number(editionId) : undefined,
      format,
      grading_scale: rowsToScale(gradingScaleRows),
      context: rubricContext.trim() || null,
      general_feedback_instructions: generalFeedbackInstructions.trim() || null,
      questions: questions.map((q) => toQuestion(q, format)),
    }
    const options = {
      onSuccess: (saved: Rubric) => {
        toast.success(isEdit ? 'Rubric saved.' : 'Rubric created.')
        onDone?.(saved)
      },
      onError: (err: unknown) =>
        toast.error(errorMessage(err, isEdit ? 'Failed to save changes.' : 'Failed to create the rubric.')),
    }
    if (isEdit) updateRubric.mutate({ rubricId: rubric!.id, ...body }, options)
    else createRubric.mutate(body, options)
  }

  const segmented = SEGMENTED_FORMATS.includes(format)

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rubric</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <Field label="Title" htmlFor="rubric-title">
              <Input id="rubric-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field
              label="Slug"
              htmlFor="rubric-slug"
              hint={isEdit ? 'Fixed after creation.' : 'Derived from the title if blank.'}
            >
              <Input
                id="rubric-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                disabled={isEdit}
                className="font-mono"
              />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <CourseSelect value={courseId} onChange={setCourseId} disabled={isEdit} />
            <EditionSelect value={editionId} onChange={setEditionId} disabled={isEdit} />
            <FormatSelect value={format} onChange={setFormat} />
          </div>
          <Field
            label="Rubric context"
            htmlFor="rubric-context"
            hint="Background shared by every question (lab setup, dataset, tools available...). Sent with each question's grading prompt."
          >
            <Textarea
              id="rubric-context"
              value={rubricContext}
              onChange={(e) => setRubricContext(e.target.value)}
              rows={3}
            />
          </Field>
          <Field
            label="General feedback instructions"
            htmlFor="rubric-general-feedback"
            hint="How to digest every question's grade and feedback into one short general feedback (e.g. “Two sentences: the strongest point, then the most important thing to review”). Leave empty for none."
          >
            <Textarea
              id="rubric-general-feedback"
              value={generalFeedbackInstructions}
              onChange={(e) => setGeneralFeedbackInstructions(e.target.value)}
              rows={3}
            />
          </Field>
        </CardContent>
      </Card>

      <GradingScaleEditor rows={gradingScaleRows} onChange={setGradingScaleRows} />

      {questions.map((q, i) => (
        <Card key={i}>
          <CardHeader>
            <CardTitle className="text-base">
              Question {i + 1}
              {q.title && <span className="font-sans font-normal text-muted-foreground"> · {q.title}</span>}
            </CardTitle>
            <CardAction>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={questions.length <= 1}
                onClick={() => setQuestions((qs) => qs.filter((_, idx) => idx !== i))}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 />
                Remove
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-[10rem_7rem_1fr_1fr]">
              <Field label="ID" htmlFor={`q${i}-id`}>
                <Input
                  id={`q${i}-id`}
                  required
                  placeholder="answer1"
                  value={q.id}
                  onChange={(e) => updateQuestion(i, { id: e.target.value })}
                  className="font-mono"
                />
              </Field>
              <Field label="Weight" htmlFor={`q${i}-weight`}>
                <Input
                  id={`q${i}-weight`}
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={q.weight}
                  onChange={(e) => updateQuestion(i, { weight: e.target.value })}
                  title="Its level score is multiplied by this in the submission's score. 0 = graded and given feedback, but not counted."
                />
              </Field>
              <Field label="Short title" htmlFor={`q${i}-title`}>
                <Input
                  id={`q${i}-title`}
                  required
                  placeholder="For lists and headers"
                  value={q.title}
                  onChange={(e) => updateQuestion(i, { title: e.target.value })}
                />
              </Field>
              <Field label={segmented ? 'Label in the document' : 'Answer slot'} htmlFor={`q${i}-field`}>
                <Input
                  id={`q${i}-field`}
                  placeholder={segmented ? 'e.g. "Exercise 3"' : 'PDF field / notebook id; defaults to ID'}
                  value={q.field}
                  onChange={(e) => updateQuestion(i, { field: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Question" htmlFor={`q${i}-question`} hint="The task as posed to the student.">
              <Textarea
                id={`q${i}-question`}
                required
                value={q.question}
                onChange={(e) => updateQuestion(i, { question: e.target.value })}
                rows={2}
              />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label="Grading instructions"
                htmlFor={`q${i}-rubric`}
                hint="What a good answer covers, common misconceptions."
              >
                <Textarea
                  id={`q${i}-rubric`}
                  required
                  value={q.rubric}
                  onChange={(e) => updateQuestion(i, { rubric: e.target.value })}
                  rows={4}
                />
              </Field>
              <Field label="Expected points" htmlFor={`q${i}-points`} hint="One per line.">
                <Textarea
                  id={`q${i}-points`}
                  value={q.expectedPointsText}
                  onChange={(e) => updateQuestion(i, { expectedPointsText: e.target.value })}
                  rows={4}
                />
              </Field>
              <Field
                label="Context"
                htmlFor={`q${i}-context`}
                hint="Environment/state at this point (handy for a lab)."
              >
                <Textarea
                  id={`q${i}-context`}
                  value={q.context}
                  onChange={(e) => updateQuestion(i, { context: e.target.value })}
                  rows={2}
                />
              </Field>
              <Field label="Model answer" htmlFor={`q${i}-model`} hint="A worked answer, for questions that have one.">
                <Textarea
                  id={`q${i}-model`}
                  value={q.modelAnswer}
                  onChange={(e) => updateQuestion(i, { modelAnswer: e.target.value })}
                  rows={2}
                />
              </Field>
            </div>
            <div className="space-y-2">
              <CheckOption
                id={`q${i}-sandbox`}
                checked={q.needsPythonSandbox}
                onChange={(v) => updateQuestion(i, { needsPythonSandbox: v })}
                label="Python sandbox for the corrector"
                hint="The grading LLM may run Python to check this answer (slower; leave off unless it helps)."
              />
              <CheckOption
                id={`q${i}-outputs`}
                checked={OUTPUT_FORMATS.includes(format) && q.includeOutputs}
                disabled={!OUTPUT_FORMATS.includes(format)}
                onChange={(v) => updateQuestion(i, { includeOutputs: v })}
                label="Include cell outputs in the answer"
                hint="Notebooks only: prints, results and errors of the student's cells."
              />
              <CheckOption
                id={`q${i}-images`}
                checked={IMAGE_FORMATS.includes(format) && q.includeImages}
                disabled={!IMAGE_FORMATS.includes(format)}
                onChange={(v) => updateQuestion(i, { includeImages: v })}
                label="Send figures to the corrector as images"
                hint="Notebooks and generic documents; needs a vision-capable model."
              />
            </div>
          </CardContent>
        </Card>
      ))}

      {weightProblem && (
        <Alert variant="destructive">
          <AlertDescription>{weightProblem}</AlertDescription>
        </Alert>
      )}

      <FormActions
        pending={pending}
        label={isEdit ? 'Save changes' : 'Create rubric'}
        disabled={scaleProblem !== null || weightProblem !== null}
        onCancel={onCancel}
      >
        <Button
          type="button"
          variant="outline"
          className="mr-auto"
          onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}
        >
          <Plus />
          Add question
        </Button>
      </FormActions>
    </form>
  )
}

function CheckOption({
  id,
  checked,
  disabled,
  onChange,
  label,
  hint,
}: {
  id: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  label: string
  hint: string
}) {
  return (
    <div className={`flex items-start gap-3 ${disabled ? 'opacity-50' : ''}`}>
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  )
}
