import type { GradeDecision, GradingScale } from '../api/types'
import { GradingDetailsTooltip } from './GradingInfo'
import { gradeColor, prettifyLevel } from '../lib/gradeColor'
import { orderedLevels } from '../lib/gradingScale'

/**
 * How an answer's level was decided (`grading/decision.py`): the decision
 * model read the question, the answer and the LLM's feedback -- not the
 * LLM's level -- and picked a level, with a probability for each. Bars are
 * in score order, each in that level's ordinal color (`GradeBadge`'s ramp);
 * the LLM's own proposal is marked for reference. On failure the grade
 * keeps the LLM's level, said here.
 */
export default function GradingDecisionPanel({ decision, scale }: { decision: GradeDecision; scale: GradingScale }) {
  return (
    <div className="space-y-1.5 rounded-md border p-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground">Grading decision</span>
        {decision.error ? (
          <span className="rounded-md bg-warning-soft px-2 py-0.5 font-medium text-warning">Failed</span>
        ) : (
          <span>
            {prettifyLevel(decision.choice ?? '')}
            {decision.confidence != null && <> · {formatProbability(decision.confidence)} confidence</>}
          </span>
        )}
        <span className="ml-auto flex items-center">
          <GradingDetailsTooltip info={decisionInfo(decision)} label="Grading decision details" />
        </span>
      </div>
      {decision.error ? (
        <p className="text-warning">
          {decision.error} -- the LLM's proposed level ({prettifyLevel(decision.llm_level)}) is used. Re-evaluate the
          decision to retry.
        </p>
      ) : (
        <ul className="space-y-0.5">
          {orderedLevels(scale).map((level) => {
            const p = decision.probabilities?.[level.id] ?? 0
            const step = gradeColor(level.id, scale)
            const chosen = level.id === decision.choice
            return (
              <li key={level.id} className="flex items-center gap-2">
                <span
                  className={`w-40 truncate ${chosen ? 'font-semibold text-foreground' : ''}`}
                  title={level.description}
                >
                  {prettifyLevel(level.id)}
                  {level.id === decision.llm_level && (
                    <span className="font-normal text-muted-foreground"> · LLM proposal</span>
                  )}
                </span>
                <span className="h-2 flex-1 rounded-sm bg-muted">
                  <span
                    className="block h-2 rounded-sm"
                    style={{ width: `${Math.round(p * 100)}%`, backgroundColor: step?.hex ?? 'var(--chart-4)' }}
                  />
                </span>
                <span className="w-10 text-right tabular-nums">{formatProbability(p)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** `decision.info` (provider, model, tokens, cost, time, where the decision
 * model was configured, ...), or -- for a decision made before that was
 * recorded -- the same shape rebuilt from its own fields. */
function decisionInfo(decision: GradeDecision): Record<string, unknown> {
  if (decision.info && Object.keys(decision.info).length > 0) return decision.info
  const usage = decision.usage ?? {}
  const tokens = Object.fromEntries(
    [
      ['input', usage.input_tokens],
      ['output', usage.output_tokens],
      ['total', usage.total_tokens],
    ].filter(([, v]) => typeof v === 'number'),
  )
  return {
    provider: decision.provider,
    model: decision.model,
    elapsed_seconds: decision.elapsed_seconds,
    ...(decision.decided_at ? { graded_at: decision.decided_at } : {}),
    ...(Object.keys(tokens).length ? { tokens } : {}),
    ...(typeof usage.cost === 'number' ? { cost: usage.cost } : {}),
  }
}

function formatProbability(p: number): string {
  return `${Math.round(p * 100)}%`
}

/** Grading grid marker: the decision failed, so the level is the LLM's own. */
export function DecisionFailedMarker() {
  return (
    <span
      className="absolute left-0.5 top-0.5 rounded-sm bg-card px-0.5 text-[10px] font-semibold leading-none text-warning"
      aria-label="Grading decision failed"
    >
      ?
    </span>
  )
}
