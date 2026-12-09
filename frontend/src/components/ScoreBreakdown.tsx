import type { ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import GradeBadge from './GradeBadge'
import { formatRawScore, formatScore, type SubmissionScore } from '../lib/gradeStats'
import { formatLevelScore } from '../lib/gradingScale'
import type { GradingScale } from '../api/types'

/**
 * A submission's weighted score, and the click-to-open breakdown behind it:
 * one row per rubric question (weight, effective grade, level score,
 * weighted points out of the question's maximum) plus the totals. Shared by
 * the submission page's header and the grading overview's Score/Raw cells,
 * from the same `submissionScore` (`lib/gradeStats.ts`).
 *
 * The popover is portalled (shadcn `Popover`), so the grading grid's scroll
 * container doesn't clip it.
 */

export const PARTIAL_NOTE = 'Partial: some question is not graded yet (it counts as 0 until it is)'

export function ScoreBreakdownTable({ score, scale }: { score: SubmissionScore; scale: GradingScale }) {
  return (
    <div className="text-xs">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1 pr-3 font-medium">Question</th>
            <th className="px-2 py-1 text-right font-medium">Weight</th>
            <th className="px-2 py-1 font-medium">Grade</th>
            <th className="px-2 py-1 text-right font-medium">Level score</th>
            <th className="py-1 pl-2 text-right font-medium">Points</th>
          </tr>
        </thead>
        <tbody>
          {score.questions.map((row) => {
            const ignored = row.weight === 0
            return (
              <tr
                key={row.question.id}
                className={`border-b border-border ${ignored ? 'text-muted-foreground' : 'text-foreground'}`}
                title={ignored ? 'Weight 0: not counted in the score' : undefined}
              >
                <td className="max-w-56 truncate py-1 pr-3" title={row.question.title}>
                  {row.question.title}
                </td>
                <td className="px-2 py-1 text-right tabular-nums">{formatRawScore(row.weight)}</td>
                <td className="whitespace-nowrap px-2 py-1">
                  {row.level ? (
                    <>
                      <GradeBadge level={row.level} scale={scale} />
                      {row.manual && (
                        <span className="ml-1 text-muted-foreground" title="Grade set manually by a TA">
                          edited
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">Not graded</span>
                  )}
                </td>
                <td className="px-2 py-1 text-right tabular-nums">
                  {row.levelScore === null ? (
                    <span
                      className="text-muted-foreground"
                      title={row.level ? 'Level not in the current scale' : undefined}
                    >
                      —
                    </span>
                  ) : (
                    formatLevelScore(row.levelScore)
                  )}
                </td>
                <td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">
                  {ignored ? (
                    <span>—</span>
                  ) : (
                    <>
                      <span
                        className={row.levelScore === null ? 'text-muted-foreground' : 'font-medium text-foreground'}
                      >
                        {formatRawScore(row.points)}
                      </span>
                      <span className="text-muted-foreground"> / {formatRawScore(row.maxPoints)}</span>
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="font-medium text-foreground">
            <td className="pt-1.5 pr-3" colSpan={4}>
              Total
            </td>
            <td className="whitespace-nowrap pt-1.5 pl-2 text-right tabular-nums">
              {formatRawScore(score.raw)}
              <span className="font-normal text-muted-foreground"> / {formatRawScore(score.max)}</span>
            </td>
          </tr>
          <tr className="font-medium text-foreground">
            <td className="pr-3" colSpan={4}>
              Score
            </td>
            <td className="pl-2 text-right tabular-nums">{formatScore(score.score)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-muted-foreground">
        Points = weight x level score. Score = total over the best possible total (every question at the top level).
      </p>
      {!score.complete && <p className="mt-1 text-warning">{PARTIAL_NOTE}.</p>}
    </div>
  )
}

/** A button (`children` is its face) that toggles the breakdown popover. */
export function ScoreBreakdownButton({
  score,
  scale,
  className = '',
  children,
}: {
  score: SubmissionScore
  scale: GradingScale
  className?: string
  children: ReactNode
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`Click for the score breakdown${score.complete ? '' : ` -- ${PARTIAL_NOTE}`}`}
          className={`rounded hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-[70vh] w-max max-w-[min(36rem,calc(100vw-1rem))] min-w-80 overflow-auto"
      >
        <ScoreBreakdownTable score={score} scale={scale} />
      </PopoverContent>
    </Popover>
  )
}

/** "78% · 23.5 / 30", greyed out while partial -- the face of the submission page's button. */
export function ScoreSummary({ score }: { score: SubmissionScore }) {
  const tone = score.complete ? 'text-foreground' : 'text-muted-foreground'
  return (
    <span className="inline-flex items-baseline gap-2 tabular-nums">
      <span className={`text-lg font-semibold ${tone}`}>{formatScore(score.score)}</span>
      <span className="text-sm">
        <span className={tone}>{formatRawScore(score.raw)}</span>
        <span className="text-muted-foreground"> / {formatRawScore(score.max)}</span>
      </span>
    </span>
  )
}
