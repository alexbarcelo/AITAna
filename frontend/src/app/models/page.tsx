import type { Metadata } from 'next'
import { Suspense } from 'react'
import ModelsPage from '@/views/ModelsPage'

export const metadata: Metadata = { title: 'Models' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <ModelsPage />
    </Suspense>
  )
}
