import type { Metadata } from 'next'
import { Suspense } from 'react'
import StudentsPage from '@/views/StudentsPage'

export const metadata: Metadata = { title: 'Students' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <StudentsPage />
    </Suspense>
  )
}
