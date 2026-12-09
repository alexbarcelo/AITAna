import type { Metadata } from 'next'
import { Suspense } from 'react'
import SubmissionDetailPage from '@/views/SubmissionDetailPage'

export const metadata: Metadata = { title: 'Submission' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <SubmissionDetailPage />
    </Suspense>
  )
}
