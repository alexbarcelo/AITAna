'use client'

import { Pencil, RefreshCw, Scale, Undo2 } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  errorMessage,
  useClearManualGrade,
  useReevaluateDecision,
  useRegradeSubmissions,
  useSetManualGrade,
} from '../api/hooks'
import { effectiveGrade, type AnsweredQuestion, type GradingScale } from '../api/types'
import { useActiveModel } from '../lib/activeModel'
import { prettifyLevel } from '../lib/gradeColor'
import { findLevel, formatLevelScore, orderedLevels } from '../lib/gradingScale'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import FormField from './form/FormField'
import GradeBadge from './GradeBadge'
import GradingDecisionPanel from './GradingDecisionPanel'

/**
 * Feedback area of one answer, plus the TA's manual override editor. An
 * override is stored as `manual_grade` next to the LLM's own `grade` (never
 * replacing it -- see `AnsweredQuestion` in `db/models.py`), so when one
 * exists the LLM's suggestion is still shown underneath; after a re-grade
 * that's how a TA notices the LLM now disagrees with their override
 * (overrides survive re-grading). Used on the submission page and in the
 * grading overview's cell dialog.
 */
export default function AnswerGradeEditor({
  submissionId,
  answer,
  scale,
  disabled,
}: {
  submissionId: number
  answer: AnsweredQuestion
  scale: GradingScale
  disabled: boolean
}) {
  const [editing, setEditing] = useState(false)
  const clear = useClearManualGrade()
  const regrade = useRegradeSubmissions()
  const reevaluate = useReevaluateDecision()
  const { decisionModels, activeDecisionModel } = useActiveModel()
  // Loaded, but none usable (no default / its provider lost its key).
  const noDecisionModel = decisionModels !== undefined && activeDecisionModel === undefined
  const grade = effectiveGrade(answer)
  // Only an LLM-graded, non-blank answer has a decision to re-run.
  const canDecide = Boolean(answer.grade) && Boolean(answer.student_answer.trim() || answer.image_count)
  const onError = (fallback: string) => (err: unknown) => toast.error(errorMessage(err, fallback))

  if (editing) {
    return <EditForm submissionId={submissionId} answer={answer} scale={scale} onDone={() => setEditing(false)} />
  }

  return (
    <div className="space-y-3">
      {answer.error && (
        <Alert variant="destructive">
          <AlertDescription>LLM grading failed: {answer.error} -- regrade this question to retry.</AlertDescription>
        </Alert>
      )}
      {grade?.feedback && <p className="text-sm whitespace-pre-wrap">{grade.feedback}</p>}
      {answer.grade?.teacher_feedback && (
        <div className="space-y-1 rounded-md border border-dashed p-2 text-xs text-muted-foreground">
          <p className="font-medium">Teacher feedback (internal, never shown to students)</p>
          <p className="whitespace-pre-wrap">{answer.grade.teacher_feedback}</p>
        </div>
      )}
      {answer.manual_grade && answer.grade && (
        <div className="space-y-1 rounded-md border border-dashed p-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="font-medium">LLM suggested:</span>
            <GradeBadge level={answer.grade.level} scale={scale} />
          </div>
          {answer.grade.feedback && <p className="whitespace-pre-wrap">{answer.grade.feedback}</p>}
        </div>
      )}
      {answer.decision && <GradingDecisionPanel decision={answer.decision} scale={scale} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={disabled}>
          <Pencil />
          {answer.manual_grade ? 'Edit grade' : grade ? 'Override grade' : 'Grade manually'}
        </Button>
        {answer.manual_grade && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              clear.mutate({ submissionId, questionId: answer.question_id }, { onError: onError('Failed to revert.') })
            }
            disabled={disabled || clear.isPending}
          >
            <Undo2 />
            {answer.grade ? 'Revert to LLM grade' : 'Remove manual grade'}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            regrade.mutate(
              { submissionIds: [submissionId], questionId: answer.question_id },
              {
                onSuccess: () => toast.success('Question queued for re-grading.'),
                onError: onError('Failed to trigger re-grading.'),
              },
            )
          }
          disabled={disabled || regrade.isPending}
          title={
            'Ask the LLM to grade only this answer again (the file is re-extracted; other answers keep their grades' +
            (answer.manual_grade ? ', and your manual grade stays in place)' : ')')
          }
        >
          <RefreshCw className={regrade.isPending ? 'animate-spin' : undefined} />
          Regrade question
        </Button>
        {canDecide && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              reevaluate.mutate(
                { submissionId, questionId: answer.question_id },
                { onError: onError('Re-evaluation failed.') },
              )
            }
            disabled={disabled || reevaluate.isPending || noDecisionModel}
            title={
              noDecisionModel
                ? 'No usable decision model -- add one in Settings > Models'
                : "Ask the decision model to pick this answer's level again, from the LLM's existing teacher feedback (no new LLM grading)" +
                  (answer.manual_grade ? '; your manual grade stays in place' : '')
            }
          >
            <Scale />
            {reevaluate.isPending ? 'Re-evaluating...' : 'Re-evaluate decision'}
          </Button>
        )}
      </div>
    </div>
  )
}

const gradeSchema = z.object({ level: z.string().min(1, 'Pick a level.'), feedback: z.string() })
type GradeValues = z.infer<typeof gradeSchema>

function EditForm({
  submissionId,
  answer,
  scale,
  onDone,
}: {
  submissionId: number
  answer: AnsweredQuestion
  scale: GradingScale
  onDone: () => void
}) {
  const initial = effectiveGrade(answer)
  const levels = orderedLevels(scale)
  const form = useForm<GradeValues>({
    resolver: zodResolver(gradeSchema),
    defaultValues: {
      level: initial?.level && findLevel(scale, initial.level) ? initial.level : (levels[0]?.id ?? ''),
      feedback: initial?.feedback ?? '',
    },
  })
  const save = useSetManualGrade()

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={form.handleSubmit((grade) =>
        save.mutate(
          { submissionId, questionId: answer.question_id, grade },
          { onSuccess: onDone, onError: (err) => toast.error(errorMessage(err, 'Failed to save the grade.')) },
        ),
      )}
    >
      <FormField control={form.control} name="level" label={<span className="sr-only">Level</span>}>
        {({ field, id }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger id={id} className="w-full" aria-label="Level">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {levels.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  <span className="font-medium">{prettifyLevel(l.id)}</span>
                  <span className="text-muted-foreground">
                    ({formatLevelScore(l.score)}) — {l.description}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField control={form.control} name="feedback" label={<span className="sr-only">Feedback</span>}>
        {({ field, id }) => <Textarea id={id} rows={4} placeholder="Feedback for the student" {...field} />}
      </FormField>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save grade'}
        </Button>
      </div>
    </form>
  )
}
