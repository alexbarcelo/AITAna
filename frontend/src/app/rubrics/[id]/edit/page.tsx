import type { Metadata } from 'next'
import { Suspense } from 'react'
import RubricEditorPage from '@/views/RubricEditorPage'

export const metadata: Metadata = { title: 'Edit rubric' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <RubricEditorPage />
    </Suspense>
  )
}
