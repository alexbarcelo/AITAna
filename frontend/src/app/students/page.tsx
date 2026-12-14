import type { Metadata } from 'next'
import { Suspense } from 'react'
import { studentsOptions } from '@/api/hooks/options'
import { Prefetched, serverClient } from '@/api/server'
import StudentsPage from '@/views/StudentsPage'

export const metadata: Metadata = { title: 'Students' }
// Prefetched from the live backend on every request, never at build time.
export const dynamic = 'force-dynamic'

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <Prefetched queries={[studentsOptions(serverClient)]}>
        <StudentsPage />
      </Prefetched>
    </Suspense>
  )
}
