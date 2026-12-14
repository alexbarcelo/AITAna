import type { Metadata } from 'next'
import { Suspense } from 'react'
import { coursesOptions } from '@/api/hooks/options'
import { Prefetched, serverClient } from '@/api/server'
import CoursesPage from '@/views/CoursesPage'

export const metadata: Metadata = { title: 'Courses' }
// Prefetched from the live backend on every request, never at build time.
export const dynamic = 'force-dynamic'

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <Prefetched queries={[coursesOptions(serverClient)]}>
        <CoursesPage />
      </Prefetched>
    </Suspense>
  )
}
