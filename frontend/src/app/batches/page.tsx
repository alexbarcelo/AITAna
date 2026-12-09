import type { Metadata } from 'next'
import { Suspense } from 'react'
import BatchesPage from '@/views/BatchesPage'

export const metadata: Metadata = { title: 'Batches' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <BatchesPage />
    </Suspense>
  )
}
