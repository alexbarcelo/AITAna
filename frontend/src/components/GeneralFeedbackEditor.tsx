'use client'

import { MessageSquareText, Pencil, Sparkles, Undo2 } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  errorMessage,
  useClearManualGeneralFeedback,
  useRegenerateGeneralFeedback,
  useSetManualGeneralFeedback,
} from '../api/hooks'
import { effectiveGeneralFeedback, type Submission } from '../api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import FormField from './form/FormField'
import { GradingDetailsTooltip } from './GradingInfo'

/**
 * The submission's general feedback (AGENTS.md "General feedback"): the
 * LLM's text plus the TA's own override, stored next to each other like an
 * answer's `grade`/`manual_grade` -- with an override, the LLM's version
 * stays visible underneath.
 *
 * "Regenerate" rewrites only the LLM's text from the current effective
 * grades, which is what's needed after overriding some grades: the general
 * feedback is not updated automatically when a grade is edited, so a notice
 * says when it's older than the latest grade edit.
 */
export default function GeneralFeedbackEditor({ submission, disabled }: { submission: Submission; disabled: boolean }) {
  const [editing, setEditing] = useState(false)
  const clear = useClearManualGeneralFeedback()
  const regenerate = useRegenerateGeneralFeedback()

  const hasInstructions =
    submission.rubric.general_feedback && !!submission.rubric.general_feedback_instructions?.trim()
  const text = effectiveGeneralFeedback(submission)
  // Nothing to show or do: the rubric asks for no general feedback and no one wrote one.
  if (!hasInstructions && !text) return null

  const llm = submission.general_feedback
  const writtenAt = typeof llm?.info?.graded_at === 'string' ? new Date(llm.info.graded_at).getTime() : null
  // A manual grade or a re-evaluated grading decision made after the
  // general feedback was written may have changed a level it digests.
  const time = (iso?: string | null) => (iso ? new Date(iso).getTime() : 0)
  const lastGradeEdit = Math.max(
    0,
    ...submission.answers.map((a) => Math.max(time(a.manual_graded_at), time(a.decision?.decided_at))),
  )
  const stale = llm != null && writtenAt != null && lastGradeEdit > writtenAt
  const canRegenerate = hasInstructions && submission.status === 'graded'

  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquareText className="size-4 text-primary" />
          General feedback
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          {submission.manual_general_feedback && (
            <Badge variant="muted" title="General feedback written by a TA">
              edited
            </Badge>
          )}
          {llm && <GradingDetailsTooltip info={llm.info ?? {}} />}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {editing ? (
          <EditForm submissionId={submission.id} initial={text ?? ''} onDone={() => setEditing(false)} />
        ) : (
          <>
            {text ? (
              <p className="text-sm whitespace-pre-wrap">{text}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {submission.status === 'graded' ? 'No general feedback yet.' : 'Written once every question is graded.'}
              </p>
            )}
            {submission.manual_general_feedback && llm && (
              <div className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
                <span className="font-medium">LLM suggested:</span>
                <p className="mt-1 whitespace-pre-wrap">{llm.feedback}</p>
              </div>
            )}
            {stale && (
              <Alert className="border-warning/30 bg-warning-soft text-warning">
                <AlertDescription className="text-warning">
                  Grades were edited after the LLM wrote this general feedback -- regenerate it to take them into
                  account.
                </AlertDescription>
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={disabled}>
                <Pencil />
                {submission.manual_general_feedback ? 'Edit' : text ? 'Override' : 'Write manually'}
              </Button>
              {submission.manual_general_feedback && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    clear.mutate(submission.id, {
                      onError: (err) => toast.error(errorMessage(err, 'Failed to revert.')),
                    })
                  }
                  disabled={disabled || clear.isPending}
                >
                  <Undo2 />
                  {llm ? 'Revert to LLM text' : 'Remove'}
                </Button>
              )}
              {hasInstructions && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    regenerate.mutate(submission.id, {
                      onError: (err) => toast.error(errorMessage(err, 'Failed to trigger regeneration.')),
                    })
                  }
                  disabled={disabled || !canRegenerate || regenerate.isPending}
                  title={
                    canRegenerate
                      ? 'Ask the LLM to write the general feedback again from the current grades (manual grades included). Nothing else is re-graded' +
                        (submission.manual_general_feedback ? '; your own general feedback stays in place.' : '.')
                      : 'Only a graded submission can have its general feedback regenerated.'
                  }
                >
                  <Sparkles />
                  {regenerate.isPending ? 'Regenerating...' : llm ? 'Regenerate' : 'Generate'}
                </Button>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

const feedbackSchema = z.object({ feedback: z.string().trim().min(1, 'Write some feedback.') })

function EditForm({ submissionId, initial, onDone }: { submissionId: number; initial: string; onDone: () => void }) {
  const save = useSetManualGeneralFeedback()
  const form = useForm<{ feedback: string }>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: { feedback: initial },
  })

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={form.handleSubmit(({ feedback }) =>
        save.mutate(
          { submissionId, feedback },
          {
            onSuccess: onDone,
            onError: (err) => toast.error(errorMessage(err, 'Failed to save the general feedback.')),
          },
        ),
      )}
    >
      <FormField control={form.control} name="feedback" label={<span className="sr-only">General feedback</span>}>
        {({ field, id }) => <Textarea id={id} rows={5} placeholder="General feedback for the student" {...field} />}
      </FormField>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  )
}
