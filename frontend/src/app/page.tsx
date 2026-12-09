import type { Metadata } from 'next'
import { Suspense } from 'react'
import SubmissionsPage from '@/views/SubmissionsPage'

export const metadata: Metadata = { title: 'Submissions' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <SubmissionsPage />
    </Suspense>
  )
}
