import { gradeColor, prettifyLevel } from '../lib/gradeColor'
import { findLevel, formatLevelScore } from '../lib/gradingScale'
import type { GradingScale } from '../api/types'

export default function GradeBadge({ level, scale }: { level: string; scale?: GradingScale }) {
  const step = gradeColor(level, scale)
  const found = findLevel(scale, level)

  // Fallback for an unrecognized level (e.g. one that no longer exists in
  // the rubric's current scale): neutral, rather than a random ramp step.
  // The ramp's own colors carry their text color, so they read the same in
  // light and dark mode.
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${step ? '' : 'bg-muted text-muted-foreground'}`}
      style={step ? { backgroundColor: step.hex, color: step.text === 'white' ? '#ffffff' : '#0b0b0b' } : undefined}
      title={found ? `${found.description} (score ${formatLevelScore(found.score)})` : undefined}
    >
      {prettifyLevel(level)}
    </span>
  )
}
