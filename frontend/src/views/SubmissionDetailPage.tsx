'use client'

import { ChevronRight, Download, FileText, Loader2, RefreshCw, Scissors } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { API_URL } from '../api/client'
import { errorMessage, useSubmission } from '../api/hooks'
import {
  effectiveGrade,
  FORMAT_FILE_INFO,
  IN_PROGRESS_STATUSES,
  SEGMENTED_FORMATS,
  submissionName,
  type AnsweredQuestion,
  type Question,
  type Submission,
} from '../api/types'
import AnswerGradeEditor from '../components/AnswerGradeEditor'
import AnswerImages from '../components/AnswerImages'
import GeneralFeedbackEditor from '../components/GeneralFeedbackEditor'
import GradeBadge from '../components/GradeBadge'
import { GradingInfoTooltip, SubmissionGradingInfoTooltip } from '../components/GradingInfo'
import PageHeader from '../components/PageHeader'
import QuestionDetails from '../components/QuestionDetails'
import { ScoreBreakdownButton, ScoreSummary } from '../components/ScoreBreakdown'
import StatusBadge from '../components/StatusBadge'
import SubmissionActions, { useRegradeSubmissionAction } from '../components/SubmissionActions'
import { UntaggedCellsBadge, UntaggedCellsSummary } from '../components/UntaggedCells'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { submissionScore } from '../lib/gradeStats'
import { parseId } from '../lib/ids'

export default function SubmissionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data: submission, isLoading, error } = useSubmission(parseId(id))
  const regrade = useRegradeSubmissionAction()
  const router = useRouter()

  if (isLoading) return <Skeleton className="h-40 w-full" />
  if (error || !submission)
    return (
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(error, 'Failed to load this submission.')}</AlertDescription>
      </Alert>
    )

  const questionsById = new Map(submission.rubric.questions.map((q) => [q.id, q]))
  const inProgress = IN_PROGRESS_STATUSES.includes(submission.status)
  const fileInfo = FORMAT_FILE_INFO[submission.rubric.format]
  const segmented = SEGMENTED_FORMATS.includes(submission.rubric.format)
  const score = submissionScore(submission.answers, submission.rubric.questions, submission.rubric.grading_scale)
  const name = submission.student || submission.label ? submissionName(submission) : 'Unmatched'
  const backTo = submission.batch_id ? `/?batch_id=${submission.batch_id}` : '/'

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Submissions', href: '/' },
          ...(submission.batch_id ? [{ label: 'Batch', href: `/?batch_id=${submission.batch_id}` }] : []),
          { label: name ?? 'Submission' },
        ]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {name}
            <StatusBadge status={submission.status} />
          </span>
        }
        meta={
          <>
            <Link href={`/rubrics/${submission.rubric.id}`} className="link">
              {submission.rubric.title}
            </Link>
            <span>{submission.edition.name}</span>
            {submission.student && <span className="font-mono">{submission.student.student_id}</span>}
            {submission.batch_internal_id && <span className="font-mono text-xs">{submission.batch_internal_id}</span>}
          </>
        }
        actions={
          <>
            {submission.answers.length > 0 && (
              <ScoreBreakdownButton score={score} scale={submission.rubric.grading_scale} className="px-2 py-1">
                <ScoreSummary score={score} />
              </ScoreBreakdownButton>
            )}
            <SubmissionGradingInfoTooltip answers={submission.answers} />
            <Button variant="outline" asChild>
              <a href={`${API_URL}/submissions/${submission.id}/file`}>
                <Download />
                Download {fileInfo.fileLabel}
              </a>
            </Button>
            {submission.original_object_key && (
              <Button variant="outline" asChild>
                <a
                  href={`${API_URL}/submissions/${submission.id}/original`}
                  title={`The file as uploaded${submission.original_filename ? ` (${submission.original_filename})` : ''}, before conversion to PDF`}
                >
                  <Download />
                  Original
                </a>
              </Button>
            )}
            <Button variant="outline" asChild>
              <a
                href={`${API_URL}/submissions/${submission.id}/feedback.html`}
                title="This student's grades and feedback as one self-contained HTML page, to hand back"
              >
                <FileText />
                Feedback report
              </a>
            </Button>
            <Button
              onClick={() => regrade.run(submission)}
              disabled={regrade.isPending}
              title="Re-extract the file and replace the LLM grades/feedback (manual grades are kept)"
            >
              <RefreshCw />
              Re-grade
            </Button>
            <SubmissionActions submission={submission} inDetail onDeleted={() => router.push(backTo)} />
          </>
        }
      />

      {inProgress && (
        <Alert>
          <Loader2 className="animate-spin" />
          <AlertDescription>
            {submission.status === 'converting'
              ? 'Converting the document to text'
              : submission.status === 'segmenting'
                ? 'The LLM is looking for where each answer starts'
                : 'Grading in progress'}{' '}
            -- this page refreshes automatically.
          </AlertDescription>
        </Alert>
      )}
      {submission.status === 'awaiting_segmentation' && (
        <Alert className="border-warning/30 bg-warning-soft">
          <Scissors className="text-warning!" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
            <span>
              {submission.segmentation_source === 'llm'
                ? 'The LLM suggested where each answer is. Review it before grading.'
                : 'Mark where each answer is in this document before grading.'}
              {submission.error && <span className="block text-destructive">{submission.error}</span>}
            </span>
            <Button size="sm" asChild>
              <Link href={`/submissions/${submission.id}/segments`}>Segment answers</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {segmented && submission.document && submission.status !== 'awaiting_segmentation' && (
        <p className="text-sm text-muted-foreground">
          Answers were cut out of the document by its segmentation.{' '}
          <Link href={`/submissions/${submission.id}/segments`} className="link">
            Review or edit the segmentation
          </Link>
          .
        </p>
      )}
      {submission.status === 'failed' && (
        <Alert variant="destructive">
          <AlertDescription>{submission.error ?? 'Grading failed.'}</AlertDescription>
        </Alert>
      )}
      {submission.status === 'graded' && submission.error && (
        <Alert className="border-warning/30 bg-warning-soft">
          <AlertDescription className="text-warning">{submission.error}</AlertDescription>
        </Alert>
      )}
      <UntaggedCellsSummary submission={submission} />

      <GeneralFeedbackEditor submission={submission} disabled={inProgress} />

      <div className="space-y-4">
        {submission.answers.map((answer) => (
          <AnswerCard
            key={answer.question_id}
            submission={submission}
            answer={answer}
            question={questionsById.get(answer.question_id)}
            disabled={inProgress}
          />
        ))}
        {submission.answers.length === 0 && !inProgress && (
          <p className="text-muted-foreground">No answers extracted yet.</p>
        )}
      </div>
    </div>
  )
}

function AnswerCard({
  submission,
  answer,
  question,
  disabled,
}: {
  submission: Submission
  answer: AnsweredQuestion
  question: Question | undefined
  disabled: boolean
}) {
  const grade = effectiveGrade(answer)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{question?.title ?? answer.question_id}</CardTitle>
        <CardAction className="flex items-center gap-2">
          <UntaggedCellsBadge count={answer.untagged_cells} />
          {answer.manual_grade && (
            <Badge variant="muted" title="Grade set manually by a TA">
              edited
            </Badge>
          )}
          {grade && <GradeBadge level={grade.level} scale={submission.rubric.grading_scale} />}
          <GradingInfoTooltip answer={answer} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {question && (
          <Collapsible className="group/q">
            <CollapsibleTrigger className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ChevronRight className="size-4 transition-transform group-data-[state=open]/q:rotate-90" />
              Question and grading criteria
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2 space-y-3">
              <p className="text-sm whitespace-pre-wrap">{question.question}</p>
              <QuestionDetails question={question} rubricContext={submission.rubric.context} />
            </CollapsibleContent>
          </Collapsible>
        )}
        <div>
          <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Answer</p>
          <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">
            {answer.student_answer || <span className="text-muted-foreground">No answer provided.</span>}
          </div>
        </div>
        <AnswerImages submissionId={submission.id} answer={answer} />
        <AnswerGradeEditor
          submissionId={submission.id}
          answer={answer}
          scale={submission.rubric.grading_scale}
          disabled={disabled}
        />
      </CardContent>
    </Card>
  )
}
