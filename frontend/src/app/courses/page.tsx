import type { Metadata } from 'next'
import { Suspense } from 'react'
import CoursesPage from '@/views/CoursesPage'

export const metadata: Metadata = { title: 'Courses' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <CoursesPage />
    </Suspense>
  )
}
