'use client'

import { ExternalLink, FileStack, Pencil, Plus, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  errorMessage,
  useCourses,
  useDeleteRubric,
  useEditions,
  useRubricSubmissionCounts,
  useRubrics,
} from '../api/hooks'
import { FORMAT_FILE_INFO, type Rubric } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import FilterSelect from '../components/FilterSelect'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDate } from '../lib/date'
import { parseId } from '../lib/ids'
import { useQueryParams } from '../lib/searchParams'

const FILTER_KEYS = ['course_id', 'edition_id']

/** Delete with a confirmation; `409` (it has submissions or batches) shows as a toast. */
export function useDeleteRubricAction() {
  const deleteRubric = useDeleteRubric()
  const confirm = useConfirm()
  return async (rubric: Rubric, onDeleted?: () => void) => {
    const ok = await confirm({
      title: `Delete rubric "${rubric.title}"?`,
      description: "Only a rubric without submissions or batches can be deleted. This can't be undone.",
      destructive: true,
    })
    if (!ok) return
    deleteRubric.mutate(rubric.id, {
      onSuccess: () => {
        toast.success('Rubric deleted.')
        onDeleted?.()
      },
      onError: (err) => toast.error(errorMessage(err, 'Failed to delete the rubric.')),
    })
  }
}

export default function RubricsPage() {
  const [params, updateParams] = useQueryParams()
  const courseId = params.get('course_id') ?? ''
  const editionId = params.get('edition_id') ?? ''
  const hasFilters = FILTER_KEYS.some((k) => params.get(k))

  const { data: courses } = useCourses()
  const { data: editions } = useEditions()
  const {
    data: rubrics,
    isLoading,
    error,
  } = useRubrics({ course_id: parseId(courseId), edition_id: parseId(editionId) })
  const { data: submissionCounts } = useRubricSubmissionCounts()
  const deleteRubric = useDeleteRubricAction()

  const setParam = (key: string, value: string) =>
    updateParams((next) => (value ? next.set(key, value) : next.delete(key)))

  const count = (r: Rubric) => submissionCounts?.[r.id] ?? 0

  const columns: Column<Rubric>[] = [
    {
      id: 'title',
      header: 'Rubric',
      cell: (r) => (
        <PrimaryCell href={`/rubrics/${r.id}`} sub={r.slug}>
          {r.title}
        </PrimaryCell>
      ),
      sortValue: (r) => r.title,
    },
    { id: 'course', header: 'Course', cell: (r) => r.course.name, sortValue: (r) => r.course.name },
    {
      id: 'edition',
      header: 'Edition',
      cell: (r) => r.edition?.name ?? <span className="text-muted-foreground">any (reusable)</span>,
      sortValue: (r) => r.edition?.name,
    },
    {
      id: 'format',
      header: 'Format',
      cell: (r) => <Badge variant="muted">{FORMAT_FILE_INFO[r.format].label}</Badge>,
      sortValue: (r) => r.format,
    },
    {
      id: 'questions',
      header: 'Questions',
      cell: (r) => <span className="tabular-nums">{r.questions.length}</span>,
      sortValue: (r) => r.questions.length,
      className: 'text-right',
    },
    {
      id: 'submissions',
      header: 'Submissions',
      cell: (r) =>
        submissionCounts ? (
          <Link href={`/?rubric_id=${r.id}`} className="link tabular-nums">
            {count(r)}
          </Link>
        ) : (
          '…'
        ),
      sortValue: count,
      className: 'text-right',
    },
    {
      id: 'updated',
      header: 'Updated',
      cell: (r) => <span className="text-muted-foreground">{formatDate(r.updated_at)}</span>,
      sortValue: (r) => r.updated_at,
    },
  ]

  return (
    <ListPage>
      <PageHeader
        title="Rubrics"
        description="One per lab or exam: the questions, how to grade them, and the grading scale."
        actions={
          <Button asChild>
            <Link href="/rubrics/new">
              <Plus />
              New rubric
            </Link>
          </Button>
        }
      />

      <DataTable
        rows={rubrics}
        columns={columns}
        rowKey={(r) => r.id}
        rowHref={(r) => `/rubrics/${r.id}`}
        loading={isLoading}
        error={error}
        initialSort={{ id: 'updated', desc: true }}
        search={{ placeholder: 'Search rubrics...', text: (r) => `${r.title} ${r.slug} ${r.course.name}` }}
        toolbar={
          <>
            <FilterSelect
              label="Course"
              allLabel="All courses"
              value={courseId}
              onChange={(v) => setParam('course_id', v)}
              options={courses?.map((c) => ({ value: String(c.id), label: c.name }))}
            />
            <FilterSelect
              label="Edition"
              allLabel="All editions"
              value={editionId}
              onChange={(v) => setParam('edition_id', v)}
              options={editions?.map((e) => ({ value: String(e.id), label: e.name }))}
            />
            {hasFilters && (
              <Button
                variant="ghost"
                onClick={() => updateParams((next) => FILTER_KEYS.forEach((k) => next.delete(k)))}
              >
                <X />
                Clear filters
              </Button>
            )}
          </>
        }
        empty={hasFilters ? 'No rubrics match these filters.' : 'No rubrics yet -- create the first one.'}
        actions={(r) => (
          <RowActions
            label={r.title}
            actions={[
              { label: 'Open', icon: ExternalLink, href: `/rubrics/${r.id}` },
              { label: 'Submissions', icon: FileStack, href: `/?rubric_id=${r.id}` },
              { label: 'Edit', icon: Pencil, href: `/rubrics/${r.id}/edit`, separator: true },
              {
                label: 'Delete',
                icon: Trash2,
                destructive: true,
                onSelect: () => deleteRubric(r),
              },
            ]}
          />
        )}
      />
    </ListPage>
  )
}
