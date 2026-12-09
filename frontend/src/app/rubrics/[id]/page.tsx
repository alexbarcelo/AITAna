import type { Metadata } from 'next'
import { Suspense } from 'react'
import RubricDetailPage from '@/views/RubricDetailPage'

export const metadata: Metadata = { title: 'Rubric' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <RubricDetailPage />
    </Suspense>
  )
}
