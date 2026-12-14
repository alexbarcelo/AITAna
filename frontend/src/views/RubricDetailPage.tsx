'use client'

import { FileStack, FlaskConical, Pencil, Trash2, Upload } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { errorMessage, useRubric, useRubricSubmissionCounts, useTestRubricAnswer } from '../api/hooks'
import { FORMAT_FILE_INFO, type GradingScale, type Question } from '../api/types'
import GradeBadge from '../components/GradeBadge'
import GradingDecisionPanel from '../components/GradingDecisionPanel'
import { DetailPage, PageError } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { formatLevelScore, orderedLevels } from '../lib/gradingScale'
import { formatDate } from '../lib/date'
import { parseId } from '../lib/ids'
import { useDeleteRubricAction } from './RubricsPage'

function QuestionTestPanel({
  rubricId,
  questionId,
  gradingScale,
}: {
  rubricId: number
  questionId: string
  gradingScale: GradingScale
}) {
  const [answer, setAnswer] = useState('')
  const testAnswer = useTestRubricAnswer()

  function handleAnswerChange(value: string) {
    setAnswer(value)
    if (testAnswer.data || testAnswer.isError) testAnswer.reset() // a stale result would misleadingly look current
  }

  return (
    <Collapsible className="border-t pt-4">
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm">
          <FlaskConical />
          Test this question
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 space-y-3">
        <p className="text-xs text-muted-foreground">
          Type a sample answer and grade it exactly as a real submission would be (with the active model) -- nothing is
          saved.
        </p>
        <Textarea
          value={answer}
          onChange={(e) => handleAnswerChange(e.target.value)}
          placeholder="Sample student answer..."
          rows={4}
        />
        <Button
          size="sm"
          onClick={() => testAnswer.mutate({ rubricId, questionId, answer })}
          disabled={testAnswer.isPending}
        >
          {testAnswer.isPending ? 'Grading...' : 'Grade this answer'}
        </Button>
        {testAnswer.isError && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(testAnswer.error, 'Grading failed.')}</AlertDescription>
          </Alert>
        )}
        {testAnswer.data && (
          <div className="space-y-2 rounded-md bg-muted p-3">
            <GradeBadge level={testAnswer.data.level} scale={gradingScale} />
            {testAnswer.data.feedback && <p className="text-sm whitespace-pre-wrap">{testAnswer.data.feedback}</p>}
            {testAnswer.data.teacher_feedback && (
              <div className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
                <p className="font-medium">Teacher feedback (internal, never shown to students)</p>
                <p className="whitespace-pre-wrap">{testAnswer.data.teacher_feedback}</p>
              </div>
            )}
            {testAnswer.data.decision && (
              <GradingDecisionPanel decision={testAnswer.data.decision} scale={gradingScale} />
            )}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

function Section({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className={muted ? 'rounded-md bg-muted p-3' : undefined}>
      <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <div className="text-sm whitespace-pre-wrap">{children}</div>
    </div>
  )
}

const FLAG_HINTS: Record<string, string> = {
  'Python sandbox': 'The grading LLM gets a sandboxed Python code-execution tool for this question.',
  'Cell outputs': "The student's cell outputs are appended to the answer sent to the LLM.",
  Figures: 'Figures found in the answer are sent to the LLM as images.',
}

function QuestionCard({
  q,
  index,
  rubricId,
  scale,
}: {
  q: Question
  index: number
  rubricId: number
  scale: GradingScale
}) {
  const flags = [
    q.needs_python_sandbox && 'Python sandbox',
    q.include_outputs && 'Cell outputs',
    q.include_images && 'Figures',
  ].filter(Boolean) as string[]
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {index + 1}. {q.title}
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono">
            {q.id}
            {q.field && q.field !== q.id ? ` (field: ${q.field})` : ''}
          </span>
          {(q.weight ?? 1) !== 1 && (
            <Badge variant="muted" title="This question's level score is multiplied by its weight in the score.">
              weight {q.weight}
            </Badge>
          )}
          {flags.map((f) => (
            <Badge key={f} variant="info" title={FLAG_HINTS[f]}>
              {f}
            </Badge>
          ))}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm whitespace-pre-wrap">{q.question}</p>
        {q.context && (
          <Section label="Context" muted>
            {q.context}
          </Section>
        )}
        <Section label="Grading instructions">{q.rubric}</Section>
        {q.model_answer && (
          <Section label="Model answer" muted>
            {q.model_answer}
          </Section>
        )}
        {(q.expected_points?.length ?? 0) > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Expected points</p>
            <ul className="list-inside list-disc text-sm">
              {q.expected_points!.map((point, idx) => (
                <li key={idx}>{point}</li>
              ))}
            </ul>
          </div>
        )}
        <QuestionTestPanel rubricId={rubricId} questionId={q.id} gradingScale={scale} />
      </CardContent>
    </Card>
  )
}

export default function RubricDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: rubric, isLoading, error } = useRubric(parseId(id))
  const deleteRubric = useDeleteRubricAction()
  const { data: submissionCounts } = useRubricSubmissionCounts()

  if (isLoading) return <Skeleton className="h-40 w-full" />
  if (error || !rubric) return <PageError message={errorMessage(error, 'Failed to load this rubric.')} />

  const count = submissionCounts?.[rubric.id] ?? 0

  return (
    <DetailPage>
      <PageHeader
        breadcrumbs={[{ label: 'Rubrics', href: '/rubrics' }, { label: rubric.title }]}
        title={rubric.title}
        meta={
          <>
            <span>
              <code className="rounded bg-muted px-1 text-xs">{rubric.slug}</code>
            </span>
            <span>
              Course:{' '}
              <Link href={`/rubrics?course_id=${rubric.course.id}`} className="link">
                {rubric.course.name}
              </Link>
            </span>
            <span>Edition: {rubric.edition ? rubric.edition.name : 'any (reusable)'}</span>
            <span>Format: {FORMAT_FILE_INFO[rubric.format].label}</span>
            <span>Updated {formatDate(rubric.updated_at)}</span>
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/?rubric_id=${rubric.id}`}>
                <FileStack />
                {submissionCounts ? count : '…'} submission{count === 1 ? '' : 's'}
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/rubrics/${rubric.id}/edit`}>
                <Pencil />
                Edit
              </Link>
            </Button>
            <RowActions
              label={rubric.title}
              actions={[
                { label: 'Upload submission', icon: Upload, href: `/upload?rubric_id=${rubric.id}` },
                {
                  label: 'Delete',
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => deleteRubric(rubric, () => router.push('/rubrics')),
                },
              ]}
            />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Grading levels</CardTitle>
            <CardDescription>Worst to best. Descriptions are what the LLM grades against.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {orderedLevels(rubric.grading_scale).map((level) => (
                <li key={level.id} className="flex items-start gap-3 text-sm">
                  <span className="w-28 shrink-0">
                    <GradeBadge level={level.id} scale={rubric.grading_scale} />
                  </span>
                  <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
                    {formatLevelScore(level.score)}
                  </span>
                  <span>{level.description}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Shared context</CardTitle>
            <CardAction>
              <Badge variant="muted">{rubric.questions.length} questions</Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            {rubric.context ? (
              <Section label="Rubric context">{rubric.context}</Section>
            ) : (
              <p className="text-sm text-muted-foreground">No rubric-wide context.</p>
            )}
            <p className="text-sm text-muted-foreground">
              {rubric.question_feedback
                ? 'Students get feedback on each question.'
                : 'Students get no per-question feedback (internal teacher feedback only).'}
            </p>
            {rubric.general_feedback && rubric.general_feedback_instructions ? (
              <Section label="General feedback instructions">{rubric.general_feedback_instructions}</Section>
            ) : (
              <p className="text-sm text-muted-foreground">No general feedback for this rubric.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg">Questions</h2>
        {rubric.questions.map((q, i) => (
          <QuestionCard key={q.id} q={q} index={i} rubricId={rubric.id} scale={rubric.grading_scale} />
        ))}
        {rubric.questions.length === 0 && <p className="text-muted-foreground">No questions.</p>}
      </div>
    </DetailPage>
  )
}
