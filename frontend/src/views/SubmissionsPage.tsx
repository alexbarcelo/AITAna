'use client'

import { Download, LayoutGrid, List, RefreshCw, Sparkles, Upload, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { API_URL } from '../api/client'
import {
  errorMessage,
  useBatch,
  useBatches,
  useCourses,
  useEditions,
  useRegenerateGeneralFeedbacks,
  useRegradeSubmissions,
  useRubrics,
  useStudents,
  useSubmissions,
} from '../api/hooks'
import {
  BATCH_TYPE_LABELS,
  effectiveGeneralFeedback,
  IN_PROGRESS_STATUSES,
  submissionName,
  type Submission,
} from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import FilterSelect from '../components/FilterSelect'
import GradingGrid from '../components/GradingGrid'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { ScoreBreakdownButton } from '../components/ScoreBreakdown'
import StatusBadge from '../components/StatusBadge'
import SubmissionActions from '../components/SubmissionActions'
import { UntaggedCellsBadge, UntaggedCellsReport } from '../components/UntaggedCells'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDateTime } from '../lib/date'
import { formatScore, submissionScore } from '../lib/gradeStats'
import { parseId } from '../lib/ids'
import { useQueryParams } from '../lib/searchParams'
import { totalUntaggedCells } from '../lib/untaggedCells'
import { batchActionItems, useBatchActions } from './BatchesPage'

const FILTER_KEYS = ['student_id', 'rubric_id', 'course_id', 'edition_id', 'batch_id']
const ALL_QUESTIONS = '__all__'

export default function SubmissionsPage() {
  const [params, updateParams] = useQueryParams()

  const studentId = params.get('student_id') ?? ''
  const rubricId = params.get('rubric_id') ?? ''
  const courseId = params.get('course_id') ?? ''
  const editionId = params.get('edition_id') ?? ''
  const batchId = params.get('batch_id') ?? ''

  // A batch has exactly one rubric, so filtering by batch also pins the
  // rubric -- no separate (redundant, possibly contradictory) rubric filter.
  const rubricImpliedByBatch = Boolean(batchId)
  // When the filters can only match one rubric, the Rubric column can go and
  // the grading overview (keyed by one rubric's questions) makes sense.
  const singleRubricFilter = Boolean(rubricId || batchId)

  const showFolderParam = params.get('show_folder')
  const showFolder = showFolderParam !== null ? showFolderParam === '1' : Boolean(batchId)
  const showOverview = params.get('overview') === '1' && singleRubricFilter

  const setParam = (key: string, value: string) =>
    updateParams((next) => {
      if (value) next.set(key, value)
      else next.delete(key)
      if (key === 'batch_id' && value) next.delete('rubric_id')
    })
  const setBoolParam = (key: string, value: boolean, defaultValue: boolean) =>
    updateParams((next) => (value === defaultValue ? next.delete(key) : next.set(key, value ? '1' : '0')))

  const { data: students } = useStudents()
  const { data: rubrics } = useRubrics()
  const { data: courses } = useCourses()
  const { data: batches } = useBatches()
  const { data: editions } = useEditions()
  const { data: batch } = useBatch(parseId(batchId))
  const batchActions = useBatchActions()

  const {
    data: submissions,
    isLoading,
    error,
  } = useSubmissions({
    student_id: parseId(studentId),
    rubric_id: parseId(rubricId),
    course_id: parseId(courseId),
    edition_id: parseId(editionId),
    batch_id: parseId(batchId),
  })

  const singleRubric = singleRubricFilter && submissions && submissions.length > 0 ? submissions[0].rubric : undefined
  // One rubric x one edition = one LMS assignment, what the general feedback
  // CSV export is scoped to. A batch, or a rubric with a fixed edition, pins
  // the edition without the edition filter.
  const singleEditionId = parseId(editionId) ?? batch?.edition.id ?? singleRubric?.edition_id ?? undefined
  const generalFeedbackCount = submissions?.filter((s) => effectiveGeneralFeedback(s)).length ?? 0
  const hasFilters = FILTER_KEYS.some((k) => params.get(k))
  const filterRubric = rubrics?.find((r) => String(r.id) === rubricId)

  const columns: Column<Submission>[] = [
    {
      id: 'name',
      header: 'Submitted by',
      cell: (s) => (
        <div className="flex items-center gap-2">
          <PrimaryCell href={`/submissions/${s.id}`}>
            {s.student || s.label ? submissionName(s) : <span className="text-muted-foreground">Unmatched</span>}
          </PrimaryCell>
          {s.label && !s.student && <Badge variant="muted">label</Badge>}
        </div>
      ),
      sortValue: (s) => submissionName(s) ?? '',
    },
    {
      id: 'folder',
      header: 'Folder',
      cell: (s) => <span className="font-mono text-xs text-muted-foreground">{s.batch_internal_id}</span>,
      sortValue: (s) => s.batch_internal_id,
      hidden: !showFolder,
    },
    {
      id: 'rubric',
      header: 'Rubric',
      cell: (s) => (
        <Link href={`/rubrics/${s.rubric.id}`} className="link">
          {s.rubric.title}
        </Link>
      ),
      sortValue: (s) => s.rubric.title,
      hidden: singleRubricFilter,
    },
    {
      id: 'edition',
      header: 'Edition',
      cell: (s) => <span className="text-muted-foreground">{s.edition.name}</span>,
      sortValue: (s) => s.edition.name,
      hidden: Boolean(batchId || editionId),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={s.status} />
          <UntaggedCellsBadge count={totalUntaggedCells(s.answers)} />
        </div>
      ),
      sortValue: (s) => s.status,
    },
    {
      id: 'score',
      header: 'Score',
      cell: (s) => {
        if (s.answers.length === 0) return <span className="text-muted-foreground">—</span>
        const score = submissionScore(s.answers, s.rubric.questions, s.rubric.grading_scale)
        return (
          <ScoreBreakdownButton score={score} scale={s.rubric.grading_scale} className="px-1 tabular-nums">
            <span className={score.complete ? 'font-medium' : 'text-muted-foreground'}>{formatScore(score.score)}</span>
          </ScoreBreakdownButton>
        )
      },
      sortValue: (s) => submissionScore(s.answers, s.rubric.questions, s.rubric.grading_scale).score,
      className: 'text-right',
    },
    {
      id: 'created',
      header: 'Uploaded',
      cell: (s) => <span className="text-muted-foreground">{formatDateTime(s.created_at)}</span>,
      sortValue: (s) => s.created_at,
    },
  ]

  return (
    <ListPage>
      <PageHeader
        breadcrumbs={batch ? [{ label: 'Batches', href: '/batches' }, { label: batch.rubric.title }] : undefined}
        title={
          batch ? `Batch: ${batch.rubric.title}` : filterRubric ? `Submissions: ${filterRubric.title}` : 'Submissions'
        }
        description={
          batch ? (
            <>
              {batch.edition.name} · {BATCH_TYPE_LABELS[batch.type]} · {batch.item_count} item(s) · uploaded{' '}
              {formatDateTime(batch.created_at)}
              {batch.original_filename && <> · {batch.original_filename}</>}
            </>
          ) : (
            'Every graded or in-progress student deliverable. Filter down to one rubric or batch for the grading overview and exports.'
          )
        }
        actions={
          <>
            {batch && (
              <RowActions
                label="Batch"
                actions={batchActionItems(batch, batchActions, {
                  inList: false,
                  onDeleted: () => setParam('batch_id', ''),
                })}
              />
            )}
            <Button asChild>
              <Link href={rubricId ? `/upload?rubric_id=${rubricId}` : '/upload'}>
                <Upload />
                Upload submission
              </Link>
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3">
          <FilterSelect
            label="Student"
            allLabel="All students"
            value={studentId}
            onChange={(v) => setParam('student_id', v)}
            options={students?.map((s) => ({ value: String(s.id), label: s.name }))}
          />
          {!rubricImpliedByBatch && (
            <FilterSelect
              label="Rubric"
              allLabel="All rubrics"
              value={rubricId}
              onChange={(v) => setParam('rubric_id', v)}
              options={rubrics?.map((r) => ({ value: String(r.id), label: r.title }))}
            />
          )}
          <FilterSelect
            label="Course"
            allLabel="All courses"
            value={courseId}
            onChange={(v) => setParam('course_id', v)}
            options={courses?.map((c) => ({ value: String(c.id), label: c.name }))}
          />
          <FilterSelect
            label="Edition"
            allLabel="All editions"
            value={editionId}
            onChange={(v) => setParam('edition_id', v)}
            options={editions?.map((e) => ({ value: String(e.id), label: e.name }))}
          />
          <FilterSelect
            label="Batch"
            allLabel="All batches"
            value={batchId}
            onChange={(v) => setParam('batch_id', v)}
            options={batches?.map((b) => ({
              value: String(b.id),
              label: `${b.rubric.title} (${formatDateTime(b.created_at)})`,
            }))}
            className="w-64 space-y-1.5"
          />
          {hasFilters && (
            <Button variant="ghost" onClick={() => updateParams((next) => FILTER_KEYS.forEach((k) => next.delete(k)))}>
              <X />
              Clear filters
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <ExportCard
          title="Feedback reports (zip)"
          description="Each student's feedback report, in the batch's folders: upload it to Moodle as feedback files."
          href={batch ? `${API_URL}/batches/${batch.id}/feedback.zip` : undefined}
          hint={batchId ? undefined : 'Select a batch to enable'}
        />
        <ExportCard
          title="General feedback (CSV)"
          description="Each student's score, raw score and general feedback, by ID number: import it into Moodle's gradebook."
          href={
            singleRubric && singleEditionId != null && generalFeedbackCount > 0
              ? `${API_URL}/submissions/general-feedback.csv?rubric_id=${singleRubric.id}&edition_id=${singleEditionId}`
              : undefined
          }
          hint={
            !singleRubric || singleEditionId == null
              ? 'Select a rubric and an edition to enable'
              : generalFeedbackCount === 0
                ? 'No general feedback yet'
                : undefined
          }
        />
      </div>

      {singleRubric && submissions && <BulkActions submissions={submissions} rubric={singleRubric} />}

      {singleRubric && submissions && <UntaggedCellsReport submissions={submissions} rubric={singleRubric} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={showOverview ? 'overview' : 'list'}
          onValueChange={(v) => setBoolParam('overview', v === 'overview', false)}
        >
          <TabsList>
            <TabsTrigger value="list">
              <List />
              List
            </TabsTrigger>
            <TabsTrigger
              value="overview"
              disabled={!singleRubricFilter}
              title={singleRubricFilter ? undefined : 'Select a batch or a rubric: the overview is per rubric'}
            >
              <LayoutGrid />
              Grading overview
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {!showOverview && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="show-folder"
              checked={showFolder}
              onCheckedChange={(v) => setBoolParam('show_folder', v === true, Boolean(batchId))}
            />
            <Label htmlFor="show-folder" className="font-normal">
              Show batch folder
            </Label>
          </div>
        )}
      </div>

      {showOverview && singleRubric && submissions ? (
        <GradingGrid submissions={submissions} rubric={singleRubric} />
      ) : (
        <DataTable
          rows={submissions}
          columns={columns}
          rowKey={(s) => s.id}
          rowHref={(s) => `/submissions/${s.id}`}
          loading={isLoading}
          error={error}
          initialSort={{ id: 'created', desc: true }}
          search={{
            placeholder: 'Search by name, label or folder...',
            text: (s) => `${submissionName(s) ?? ''} ${s.student?.student_id ?? ''} ${s.batch_internal_id ?? ''}`,
          }}
          empty={hasFilters ? 'No submissions match these filters.' : 'No submissions yet -- upload one.'}
          actions={(s) => <SubmissionActions submission={s} />}
        />
      )}
    </ListPage>
  )
}

/** Regrade / regenerate the listed submissions -- only when they all share one rubric. */
function BulkActions({ submissions, rubric }: { submissions: Submission[]; rubric: Submission['rubric'] }) {
  const regrade = useRegradeSubmissions()
  const regenerate = useRegenerateGeneralFeedbacks()
  const confirm = useConfirm()
  const [questionId, setQuestionId] = useState(ALL_QUESTIONS)
  // Drop a stale pick when the rubric changes to one without that question.
  const question = rubric.questions.some((q) => q.id === questionId) ? questionId : ALL_QUESTIONS
  const anyInProgress = submissions.some((s) => IN_PROGRESS_STATUSES.includes(s.status))
  const hasGeneralFeedback = rubric.general_feedback && Boolean(rubric.general_feedback_instructions?.trim())

  async function handleRegrade() {
    const ok = await confirm({
      title: `Re-grade ${submissions.length} submission(s)?`,
      description:
        (question === ALL_QUESTIONS
          ? 'Each file is re-extracted and every question re-graded, replacing the LLM grades (manual grades are kept).'
          : 'Only the selected question is re-graded; other answers keep their grades.') +
        (anyInProgress ? ' Some are still in progress (or stuck if their job was lost).' : ''),
      confirmLabel: 'Re-grade',
    })
    if (!ok) return
    regrade.mutate(
      { submissionIds: submissions.map((s) => s.id), questionId: question === ALL_QUESTIONS ? undefined : question },
      {
        onSuccess: (result) => toast.success(`Queued ${result.regraded} submission(s) for re-grading.`),
        onError: (err) => toast.error(errorMessage(err, 'Failed to trigger re-grading.')),
      },
    )
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">
          The {submissions.length} listed submission{submissions.length === 1 ? '' : 's'}:
        </span>
        <Select value={question} onValueChange={setQuestionId}>
          <SelectTrigger className="w-56" aria-label="Question to regrade">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_QUESTIONS}>All questions</SelectItem>
            {rubric.questions.map((q) => (
              <SelectItem key={q.id} value={q.id}>
                {q.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={handleRegrade} disabled={regrade.isPending}>
          <RefreshCw className={regrade.isPending ? 'animate-spin' : undefined} />
          {question === ALL_QUESTIONS ? 'Re-grade all' : 'Re-grade question'}
        </Button>
        {hasGeneralFeedback && (
          <Button
            variant="outline"
            disabled={regenerate.isPending}
            title="Rewrite only the general feedback from the current (effective) grades; nothing is re-graded. Ungraded submissions are skipped."
            onClick={() =>
              regenerate.mutate(
                submissions.map((s) => s.id),
                {
                  onSuccess: (r) =>
                    toast.success(
                      `Queued ${r.regenerated} submission(s)${r.skipped > 0 ? ` (skipped ${r.skipped} not graded)` : ''}.`,
                    ),
                  onError: (err) => toast.error(errorMessage(err, 'Failed to trigger the regeneration.')),
                },
              )
            }
          >
            <Sparkles />
            Regenerate general feedback
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

/** One export: always shown, so its existence and purpose are visible even
 * when the filters don't allow it yet -- then greyed out, with `hint` saying
 * what's missing. */
function ExportCard({
  title,
  description,
  href,
  hint,
}: {
  title: string
  description: string
  href?: string
  hint?: string
}) {
  const enabled = Boolean(href) && !hint
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-lg border p-4 ${enabled ? 'bg-card' : 'border-dashed bg-muted/40'}`}
    >
      <div className={enabled ? '' : 'opacity-70'}>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground italic">{hint}</p>}
      </div>
      {enabled ? (
        <Button variant="outline" size="sm" asChild>
          <a href={href}>
            <Download />
            Download
          </a>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          <Download />
          Download
        </Button>
      )}
    </div>
  )
}
