'use client'

import { Plus, Trash2 } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import type { ReactNode } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type Control } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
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
import Combobox from './form/Combobox'
import FileDropzone from './form/FileDropzone'
import FormField from './form/FormField'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import Field from './Field'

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
 * doesn't matter. Rows are the form's `gradingScale` field array.
 */
function GradingScaleEditor({ control }: { control: Control<RubricValues> }) {
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'gradingScale' })
  const rows = useWatch({ control, name: 'gradingScale' })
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
              if (preset) replace(scaleToRows(preset.scale))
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
        {fields.map((row, i) => (
          <div key={row.id} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Controller
              control={control}
              name={`gradingScale.${i}.id`}
              render={({ field, fieldState }) => (
                <Input
                  aria-label="Level id"
                  aria-invalid={fieldState.invalid}
                  placeholder="e.g. solid"
                  className="w-40 font-mono"
                  {...field}
                />
              )}
            />
            <Controller
              control={control}
              name={`gradingScale.${i}.score`}
              render={({ field, fieldState }) => (
                <Input
                  aria-label="Score"
                  aria-invalid={fieldState.invalid}
                  type="number"
                  step="any"
                  placeholder="score"
                  className="w-24 tabular-nums"
                  {...field}
                />
              )}
            />
            <Controller
              control={control}
              name={`gradingScale.${i}.description`}
              render={({ field, fieldState }) => (
                <Input
                  aria-label="Description"
                  aria-invalid={fieldState.invalid}
                  placeholder="What an answer at this level looks like"
                  className="min-w-48 flex-1"
                  {...field}
                />
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove level"
              disabled={fields.length <= 1}
              onClick={() => remove(i)}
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
          onClick={() => append({ id: '', description: '', score: '' })}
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
  error,
}: {
  value: string
  onChange: (courseId: string) => void
  error?: string
  disabled?: boolean
  /** YAML upload: the file's `course_slug:` may provide it instead. */
  optional?: boolean
}) {
  const { data: courses } = useCourses()
  return (
    <Field
      error={error}
      label={optional ? 'Course (or course_slug in the file)' : 'Course'}
      hint={disabled ? "A rubric's course is fixed after creation." : undefined}
    >
      <Combobox
        value={value}
        onChange={onChange}
        disabled={disabled}
        placeholder="Select a course"
        options={courses?.map((c) => ({ value: String(c.id), label: c.name }))}
      />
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
      <Combobox
        value={value}
        onChange={onChange}
        disabled={disabled}
        clearLabel="No fixed edition (reusable)"
        options={editions?.map((e) => ({ value: String(e.id), label: e.name }))}
      />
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

const required = z.string().trim().min(1, 'Required.')

const manualSchema = z.object({
  title: required,
  slug: z.string(),
  courseId: z.string().min(1, 'Pick a course.'),
  editionId: z.string(),
  format: z.enum(FORMAT_OPTIONS as [SubmissionFormat, ...SubmissionFormat[]]),
  context: z.string(),
  generalFeedbackInstructions: z.string(),
  questionFeedback: z.boolean(),
  generalFeedback: z.boolean(),
  gradingScale: z.array(z.object({ id: required, description: required, score: required })).min(1),
  questions: z
    .array(
      z.object({
        id: required,
        field: z.string(),
        title: required,
        question: required,
        context: z.string(),
        rubric: required,
        modelAnswer: z.string(),
        expectedPointsText: z.string(),
        needsPythonSandbox: z.boolean(),
        includeOutputs: z.boolean(),
        includeImages: z.boolean(),
        weight: required,
      }),
    )
    .min(1),
})
type RubricValues = z.infer<typeof manualSchema>

const yamlSchema = z.object({
  file: z.instanceof(File, { message: 'Choose the YAML file.' }).nullable(),
  slug: z.string(),
  courseId: z.string(),
  editionId: z.string(),
  format: z.enum(FORMAT_OPTIONS as [SubmissionFormat, ...SubmissionFormat[]]),
})
type YamlValues = z.infer<typeof yamlSchema>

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
  const form = useForm<YamlValues>({
    resolver: zodResolver(yamlSchema.refine((v) => v.file, { path: ['file'], message: 'Choose the YAML file.' })),
    defaultValues: {
      file: null,
      slug: rubric?.slug ?? '',
      // Select values are strings; ids are numbers -- converted on submit.
      courseId: rubric ? String(rubric.course.id) : '',
      editionId: rubric?.edition ? String(rubric.edition.id) : '',
      format: rubric?.format ?? 'pdf_form',
    },
  })

  function onSubmit(v: YamlValues) {
    if (!v.file) return
    const base = {
      file: v.file,
      slug: v.slug || undefined,
      courseId: v.courseId ? Number(v.courseId) : undefined,
      editionId: v.editionId ? Number(v.editionId) : undefined,
      format: v.format,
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
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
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
          <FormField control={form.control} name="file" label="YAML file">
            {({ field, id }) => (
              <FileDropzone id={id} file={field.value} onChange={field.onChange} extensions={['.yaml', '.yml']} />
            )}
          </FormField>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <FormField
              control={form.control}
              name="slug"
              label="Slug"
              hint={isEdit ? 'Fixed after creation.' : 'Defaults to the filename, or a slug: key in the file.'}
            >
              {({ field, id }) => <Input id={id} disabled={isEdit} className="font-mono" {...field} />}
            </FormField>
            <Controller
              control={form.control}
              name="courseId"
              render={({ field }) => (
                <CourseSelect value={field.value} onChange={field.onChange} disabled={isEdit} optional />
              )}
            />
            <Controller
              control={form.control}
              name="editionId"
              render={({ field }) => <EditionSelect value={field.value} onChange={field.onChange} disabled={isEdit} />}
            />
            <Controller
              control={form.control}
              name="format"
              render={({ field }) => <FormatSelect value={field.value} onChange={field.onChange} />}
            />
          </div>
          <FormActions pending={pending} label={isEdit ? 'Upload and replace' : 'Upload'} onCancel={onCancel} />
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
  const form = useForm<RubricValues>({
    resolver: zodResolver(manualSchema),
    defaultValues: {
      title: rubric?.title ?? '',
      slug: rubric?.slug ?? '',
      // Select values are strings; ids are numbers -- converted on submit.
      courseId: rubric ? String(rubric.course.id) : '',
      editionId: rubric?.edition ? String(rubric.edition.id) : '',
      format: rubric?.format ?? 'pdf_form',
      context: rubric?.context ?? '',
      generalFeedbackInstructions: rubric?.general_feedback_instructions ?? '',
      questionFeedback: rubric?.question_feedback ?? true,
      generalFeedback: rubric?.general_feedback ?? true,
      gradingScale: scaleToRows(rubric?.grading_scale ?? GRADING_SCALE_PRESETS[0].scale),
      questions: rubric ? rubric.questions.map(questionToDraft) : [emptyQuestion()],
    },
  })
  const { control } = form
  const questionFields = useFieldArray({ control, name: 'questions' })
  const [format, questions, gradingScaleRows, generalFeedbackOn] = useWatch({
    control,
    name: ['format', 'questions', 'gradingScale', 'generalFeedback'],
  })

  const scaleProblem = gradingScaleProblem(rowsToScale(gradingScaleRows))
  const weightProblem = weightsProblem(questions)

  function onSubmit(v: RubricValues) {
    const body = {
      title: v.title.trim(),
      slug: v.slug || undefined,
      course_id: Number(v.courseId),
      edition_id: v.editionId ? Number(v.editionId) : undefined,
      format: v.format,
      grading_scale: rowsToScale(v.gradingScale),
      context: v.context.trim() || null,
      general_feedback_instructions: v.generalFeedbackInstructions.trim() || null,
      question_feedback: v.questionFeedback,
      general_feedback: v.generalFeedback,
      questions: v.questions.map((q) => toQuestion(q, v.format)),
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
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rubric</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <FormField control={control} name="title" label="Title">
              {({ field, id }) => <Input id={id} {...field} />}
            </FormField>
            <FormField
              control={control}
              name="slug"
              label="Slug"
              hint={isEdit ? 'Fixed after creation.' : 'Derived from the title if blank.'}
            >
              {({ field, id }) => <Input id={id} disabled={isEdit} className="font-mono" {...field} />}
            </FormField>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Controller
              control={control}
              name="courseId"
              render={({ field, fieldState }) => (
                <CourseSelect
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isEdit}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="editionId"
              render={({ field }) => <EditionSelect value={field.value} onChange={field.onChange} disabled={isEdit} />}
            />
            <Controller
              control={control}
              name="format"
              render={({ field }) => <FormatSelect value={field.value} onChange={field.onChange} />}
            />
          </div>
          <FormField
            control={control}
            name="context"
            label="Rubric context"
            hint="Background shared by every question (lab setup, dataset, tools available...). Sent with each question's grading prompt."
          >
            {({ field, id }) => <Textarea id={id} rows={3} {...field} />}
          </FormField>
          <Controller
            control={control}
            name="questionFeedback"
            render={({ field }) => (
              <CheckOption
                id="question-feedback"
                checked={field.value}
                onChange={field.onChange}
                label="Give students feedback on each question"
                hint="Turn off for an exam: the grading LLM then writes only its internal teacher feedback, which never reaches students."
              />
            )}
          />
          <Controller
            control={control}
            name="generalFeedback"
            render={({ field }) => (
              <CheckOption
                id="general-feedback"
                checked={field.value}
                onChange={field.onChange}
                label="Give students a general feedback"
                hint="One submission-wide text, written when the instructions below are set."
              />
            )}
          />
          <FormField
            control={control}
            name="generalFeedbackInstructions"
            label="General feedback instructions"
            hint="How to digest every question's grade and feedback into one short general feedback (e.g. “Two sentences: the strongest point, then the most important thing to review”). Leave empty for none."
          >
            {({ field, id }) => <Textarea id={id} rows={3} disabled={!generalFeedbackOn} {...field} />}
          </FormField>
        </CardContent>
      </Card>

      <GradingScaleEditor control={control} />

      {questionFields.fields.map((item, i) => (
        <Card key={item.id}>
          <CardHeader>
            <CardTitle className="text-base">
              Question {i + 1}
              {questions[i]?.title && (
                <span className="font-sans font-normal text-muted-foreground"> · {questions[i].title}</span>
              )}
            </CardTitle>
            <CardAction>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={questionFields.fields.length <= 1}
                onClick={() => questionFields.remove(i)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 />
                Remove
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-[10rem_7rem_1fr_1fr]">
              <FormField control={control} name={`questions.${i}.id`} label="ID">
                {({ field, id }) => <Input id={id} placeholder="answer1" className="font-mono" {...field} />}
              </FormField>
              <FormField control={control} name={`questions.${i}.weight`} label="Weight">
                {({ field, id }) => (
                  <Input
                    id={id}
                    type="number"
                    min={0}
                    step="any"
                    title="Its level score is multiplied by this in the submission's score. 0 = graded and given feedback, but not counted."
                    {...field}
                  />
                )}
              </FormField>
              <FormField control={control} name={`questions.${i}.title`} label="Short title">
                {({ field, id }) => <Input id={id} placeholder="For lists and headers" {...field} />}
              </FormField>
              <FormField
                control={control}
                name={`questions.${i}.field`}
                label={segmented ? 'Label in the document' : 'Answer slot'}
              >
                {({ field, id }) => (
                  <Input
                    id={id}
                    placeholder={segmented ? 'e.g. "Exercise 3"' : 'PDF field / notebook id; defaults to ID'}
                    {...field}
                  />
                )}
              </FormField>
            </div>
            <FormField
              control={control}
              name={`questions.${i}.question`}
              label="Question"
              hint="The task as posed to the student."
            >
              {({ field, id }) => <Textarea id={id} rows={2} {...field} />}
            </FormField>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                control={control}
                name={`questions.${i}.rubric`}
                label="Grading instructions"
                hint="What a good answer covers, common misconceptions."
              >
                {({ field, id }) => <Textarea id={id} rows={4} {...field} />}
              </FormField>
              <FormField
                control={control}
                name={`questions.${i}.expectedPointsText`}
                label="Expected points"
                hint="One per line."
              >
                {({ field, id }) => <Textarea id={id} rows={4} {...field} />}
              </FormField>
              <FormField
                control={control}
                name={`questions.${i}.context`}
                label="Context"
                hint="Environment/state at this point (handy for a lab)."
              >
                {({ field, id }) => <Textarea id={id} rows={2} {...field} />}
              </FormField>
              <FormField
                control={control}
                name={`questions.${i}.modelAnswer`}
                label="Model answer"
                hint="A worked answer, for questions that have one."
              >
                {({ field, id }) => <Textarea id={id} rows={2} {...field} />}
              </FormField>
            </div>
            <div className="space-y-2">
              <Controller
                control={control}
                name={`questions.${i}.needsPythonSandbox`}
                render={({ field }) => (
                  <CheckOption
                    id={`q${i}-sandbox`}
                    checked={field.value}
                    onChange={field.onChange}
                    label="Python sandbox for the corrector"
                    hint="The grading LLM may run Python to check this answer (slower; leave off unless it helps)."
                  />
                )}
              />
              <Controller
                control={control}
                name={`questions.${i}.includeOutputs`}
                render={({ field }) => (
                  <CheckOption
                    id={`q${i}-outputs`}
                    checked={OUTPUT_FORMATS.includes(format) && field.value}
                    disabled={!OUTPUT_FORMATS.includes(format)}
                    onChange={field.onChange}
                    label="Include cell outputs in the answer"
                    hint="Notebooks only: prints, results and errors of the student's cells."
                  />
                )}
              />
              <Controller
                control={control}
                name={`questions.${i}.includeImages`}
                render={({ field }) => (
                  <CheckOption
                    id={`q${i}-images`}
                    checked={IMAGE_FORMATS.includes(format) && field.value}
                    disabled={!IMAGE_FORMATS.includes(format)}
                    onChange={field.onChange}
                    label="Send figures to the corrector as images"
                    hint="Notebooks and generic documents; needs a vision-capable model."
                  />
                )}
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
          onClick={() => questionFields.append(emptyQuestion())}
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
