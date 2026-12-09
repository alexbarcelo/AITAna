import type { Metadata } from 'next'
import { Suspense } from 'react'
import SegmentationEditorPage from '@/views/SegmentationEditorPage'

export const metadata: Metadata = { title: 'Segmentation' }

export default function Page() {
  // Suspense: the view reads the query string (useSearchParams).
  return (
    <Suspense>
      <SegmentationEditorPage />
    </Suspense>
  )
}
