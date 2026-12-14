import type { Metadata } from 'next'
import { Suspense } from 'react'
import { editionsOptions } from '@/api/hooks/options'
import { Prefetched, serverClient } from '@/api/server'
import EditionsPage from '@/views/EditionsPage'

export const metadata: Metadata = { title: 'Editions' }
// Prefetched from the live backend on every request, never at build time.
export const dynamic = 'force-dynamic'

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <Prefetched queries={[editionsOptions(serverClient)]}>
        <EditionsPage />
      </Prefetched>
    </Suspense>
  )
}
