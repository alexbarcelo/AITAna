'use client'

import { useParams, useRouter } from 'next/navigation'
import { errorMessage, useRubric } from '../api/hooks'
import { DetailPage, PageError } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RubricForm from '../components/RubricForm'
import { Skeleton } from '@/components/ui/skeleton'
import { parseId } from '../lib/ids'

/** `/rubrics/new` (no id) and `/rubrics/[id]/edit`. */
export default function RubricEditorPage() {
  const { id } = useParams<{ id?: string }>()
  const router = useRouter()
  const rubricId = parseId(id)
  const { data: rubric, isLoading, error } = useRubric(rubricId)

  if (rubricId && isLoading) return <Skeleton className="h-40 w-full" />
  if (rubricId && (error || !rubric)) return <PageError message={errorMessage(error, 'Failed to load this rubric.')} />

  return (
    <DetailPage>
      <PageHeader
        breadcrumbs={[
          { label: 'Rubrics', href: '/rubrics' },
          ...(rubric
            ? [{ label: rubric.title, href: `/rubrics/${rubric.id}` }, { label: 'Edit' }]
            : [{ label: 'New' }]),
        ]}
        title={rubric ? `Edit ${rubric.title}` : 'New rubric'}
        description={
          rubric
            ? 'Changes apply to future gradings; re-grade existing submissions to apply them there.'
            : 'Upload a rubric YAML file, or build it question by question.'
        }
      />
      <RubricForm
        rubric={rubric}
        onDone={(saved) => router.push(`/rubrics/${saved.id}`)}
        onCancel={() => router.push(rubric ? `/rubrics/${rubric.id}` : '/rubrics')}
      />
    </DetailPage>
  )
}
