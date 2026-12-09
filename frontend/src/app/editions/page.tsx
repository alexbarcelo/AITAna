import type { Metadata } from 'next'
import { Suspense } from 'react'
import EditionsPage from '@/views/EditionsPage'

export const metadata: Metadata = { title: 'Editions' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <EditionsPage />
    </Suspense>
  )
}
