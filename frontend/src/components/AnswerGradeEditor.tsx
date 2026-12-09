import { useState } from 'react'
import {
  useClearManualGrade,
  useDecisionModel,
  useReevaluateDecision,
  useRegradeSubmissions,
  useSetManualGrade,
} from '../api/hooks'
import { effectiveGrade, type AnsweredQuestion, type GradingScale } from '../api/types'
import { prettifyLevel } from '../lib/gradeColor'
import GradingDecisionPanel from './GradingDecisionPanel'
import GradeBadge from './GradeBadge'
import { findLevel, formatLevelScore, orderedLevels } from '../lib/gradingScale'

/**
 * Feedback area of one answer card on the submission page, plus the TA's
 * manual override editor. An override is stored as `manual_grade` next to
 * the LLM's own `grade` (never replacing it -- see `AnsweredQuestion` in
 * `db/models.py`), so when one exists the LLM's suggestion is
 * still shown underneath; after a re-grade that's how a TA notices the LLM
 * now disagrees with their override (overrides survive re-grading).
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
  const { data: decisionModel } = useDecisionModel()
  const grade = effectiveGrade(answer)
  // Only an LLM-graded, non-blank answer has a decision to re-run.
  const canDecide = Boolean(answer.grade) && Boolean(answer.student_answer.trim() || answer.image_count)

  if (editing) {
    return <EditForm submissionId={submissionId} answer={answer} scale={scale} onDone={() => setEditing(false)} />
  }

  return (
    <div className="space-y-2">
      {answer.error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          LLM grading failed: {answer.error} -- regrade this question to retry.
        </p>
      )}
      {grade && <p className="text-sm text-slate-600">{grade.feedback}</p>}
      {answer.manual_grade && answer.grade && (
        <div className="rounded border border-dashed border-slate-200 p-2 text-xs text-slate-500">
          <span className="mr-2 font-medium">LLM suggested:</span>
          <GradeBadge level={answer.grade.level} scale={scale} />
          <p className="mt-1">{answer.grade.feedback}</p>
        </div>
      )}
      {answer.decision && <GradingDecisionPanel decision={answer.decision} scale={scale} />}
      <div className="flex items-center gap-3 text-xs">
        <button
          type="button"
          onClick={() => setEditing(true)}
          disabled={disabled}
          className="font-medium text-slate-600 hover:underline disabled:opacity-50"
        >
          {answer.manual_grade ? 'Edit grade' : grade ? 'Override grade' : 'Grade manually'}
        </button>
        {answer.manual_grade && (
          <button
            type="button"
            onClick={() => clear.mutate({ submissionId, questionId: answer.question_id })}
            disabled={disabled || clear.isPending}
            className="text-slate-500 hover:underline disabled:opacity-50"
          >
            {answer.grade ? 'Revert to LLM grade' : 'Remove manual grade'}
          </button>
        )}
        <button
          type="button"
          onClick={() => regrade.mutate({ submissionIds: [submissionId], questionId: answer.question_id })}
          disabled={disabled || regrade.isPending}
          title={
            'Ask the LLM to grade only this answer again (the file is re-extracted; other answers keep their grades' +
            (answer.manual_grade ? ', and your manual grade stays in place)' : ')')
          }
          className="text-slate-500 hover:underline disabled:opacity-50"
        >
          {regrade.isPending ? 'Re-grading...' : 'Regrade question'}
        </button>
        {canDecide && (
          <button
            type="button"
            onClick={() => reevaluate.mutate({ submissionId, questionId: answer.question_id })}
            disabled={disabled || reevaluate.isPending || decisionModel?.available === false}
            title={
              decisionModel?.available === false
                ? `No usable decision model: ${decisionModel.unavailable_reason}`
                : "Ask the decision model to pick this answer's level again, from the LLM's existing feedback (no new LLM grading)" +
                  (answer.manual_grade ? '; your manual grade stays in place' : '')
            }
            className="text-slate-500 hover:underline disabled:opacity-50"
          >
            {reevaluate.isPending ? 'Re-evaluating...' : 'Re-evaluate grading decision'}
          </button>
        )}
        {clear.isError && <span className="text-red-600">Failed to revert.</span>}
        {reevaluate.isError && (
          <span className="text-red-600">
            {(reevaluate.error as { message?: string })?.message ?? 'Re-evaluation failed.'}
          </span>
        )}
        {regrade.isError && <span className="text-red-600">Failed to trigger re-grading.</span>}
      </div>
    </div>
  )
}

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
  const [level, setLevel] = useState(
    initial?.level && findLevel(scale, initial.level) ? initial.level : (levels[0]?.id ?? ''),
  )
  const [feedback, setFeedback] = useState(initial?.feedback ?? '')
  const save = useSetManualGrade()

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ submissionId, questionId: answer.question_id, grade: { level, feedback } }, { onSuccess: onDone })
      }}
    >
      <select
        value={level}
        onChange={(e) => setLevel(e.target.value)}
        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
      >
        {levels.map((l) => (
          <option key={l.id} value={l.id}>
            {prettifyLevel(l.id)} ({formatLevelScore(l.score)}) — {l.description}
          </option>
        ))}
      </select>
      <textarea
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
        rows={3}
        placeholder="Feedback for the student"
        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
      />
      {save.isError && <p className="text-sm text-red-600">Failed to save the grade.</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {save.isPending ? 'Saving...' : 'Save'}
        </button>
      </div>
    </form>
  )
}
