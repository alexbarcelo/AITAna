import type { Metadata } from 'next'
import { Suspense } from 'react'
import RubricsPage from '@/views/RubricsPage'

export const metadata: Metadata = { title: 'Rubrics' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <RubricsPage />
    </Suspense>
  )
}
