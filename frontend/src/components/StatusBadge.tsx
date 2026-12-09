import type { SubmissionStatus } from '../api/types'
import { Badge } from '@/components/ui/badge'
import { Loader2 } from 'lucide-react'

const VARIANT: Record<SubmissionStatus, 'muted' | 'info' | 'warning' | 'success' | 'destructive'> = {
  pending: 'muted',
  converting: 'info',
  segmenting: 'info',
  awaiting_segmentation: 'warning',
  extracting: 'info',
  grading: 'info',
  graded: 'success',
  failed: 'destructive',
}

const WORKING: SubmissionStatus[] = ['converting', 'segmenting', 'extracting', 'grading']

export default function StatusBadge({ status }: { status: SubmissionStatus }) {
  return (
    <Badge variant={VARIANT[status]} className="capitalize">
      {WORKING.includes(status) && <Loader2 className="size-3 animate-spin" />}
      {status.replaceAll('_', ' ')}
    </Badge>
  )
}
