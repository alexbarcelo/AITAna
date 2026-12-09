import type { Metadata } from 'next'
import { Suspense } from 'react'
import UploadSubmissionPage from '@/views/UploadSubmissionPage'

export const metadata: Metadata = { title: 'Upload submission' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <UploadSubmissionPage />
    </Suspense>
  )
}
