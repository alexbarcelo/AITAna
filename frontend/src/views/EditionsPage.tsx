'use client'

import { BookOpenCheck, FileStack, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  errorMessage,
  useCreateEdition,
  useDeleteEdition,
  useEditions,
  useRubrics,
  useUpdateEdition,
} from '../api/hooks'
import type { Edition } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import NameSlugDialog from '../components/NameSlugDialog'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDate } from '../lib/date'
import { coursesForEdition } from '../lib/editions'

/**
 * Editions are global: a "2026/27" here backs a BDM rubric and an ML rubric
 * alike. Which courses use one is derived from rubrics (see `lib/editions.ts`).
 */
export default function EditionsPage() {
  const { data: editions, isLoading, error } = useEditions()
  const { data: rubrics } = useRubrics()
  const createEdition = useCreateEdition()
  const updateEdition = useUpdateEdition()
  const deleteEdition = useDeleteEdition()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<{ edition?: Edition } | null>(null)

  const rubricCount = (editionId: number) => rubrics?.filter((r) => r.edition?.id === editionId).length

  async function handleDelete(edition: Edition) {
    const ok = await confirm({
      title: `Delete edition "${edition.name}"?`,
      description: "Only an edition no rubric, submission or batch uses can be deleted. This can't be undone.",
      destructive: true,
    })
    if (!ok) return
    deleteEdition.mutate(edition.id, {
      onSuccess: () => toast.success('Edition deleted.'),
      onError: (err) => toast.error(errorMessage(err, 'Failed to delete the edition.')),
    })
  }

  const columns: Column<Edition>[] = [
    {
      id: 'name',
      header: 'Edition',
      cell: (e) => (
        <PrimaryCell href={`/rubrics?edition_id=${e.id}`} sub={e.slug}>
          {e.name}
        </PrimaryCell>
      ),
      sortValue: (e) => e.name,
    },
    {
      id: 'courses',
      header: 'Used by',
      cell: (e) => {
        const courses = rubrics ? coursesForEdition(rubrics, e.id) : []
        if (courses.length === 0) return <span className="text-muted-foreground">—</span>
        return (
          <div className="flex flex-wrap gap-1">
            {courses.map((course) => (
              <Badge key={course.id} variant="outline" asChild>
                <Link href={`/rubrics?course_id=${course.id}&edition_id=${e.id}`}>{course.name}</Link>
              </Badge>
            ))}
          </div>
        )
      },
    },
    {
      id: 'rubrics',
      header: 'Pinned rubrics',
      cell: (e) => <span className="tabular-nums">{rubricCount(e.id) ?? '…'}</span>,
      sortValue: (e) => rubricCount(e.id) ?? 0,
      className: 'text-right w-32',
    },
    {
      id: 'created',
      header: 'Created',
      cell: (e) => <span className="text-muted-foreground">{formatDate(e.created_at)}</span>,
      sortValue: (e) => e.created_at,
      className: 'w-32',
    },
  ]

  return (
    <ListPage>
      <PageHeader
        title="Editions"
        description="A term, e.g. “2026/27” -- global, shared by every course taught that term. Rubrics may pin one; every submission records the one it was handed in under."
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus />
            New edition
          </Button>
        }
      />

      <DataTable
        rows={editions}
        columns={columns}
        rowKey={(e) => e.id}
        rowHref={(e) => `/rubrics?edition_id=${e.id}`}
        loading={isLoading}
        error={error}
        search={{ placeholder: 'Search editions...', text: (e) => `${e.name} ${e.slug}` }}
        empty="No editions yet -- create the first one."
        actions={(e) => (
          <RowActions
            label={e.name}
            actions={[
              { label: 'Rubrics', icon: BookOpenCheck, href: `/rubrics?edition_id=${e.id}` },
              { label: 'Submissions', icon: FileStack, href: `/?edition_id=${e.id}` },
              { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ edition: e }), separator: true },
              { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => handleDelete(e) },
            ]}
          />
        )}
      />

      <NameSlugDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog?.edition ? 'Edit edition' : 'New edition'}
        description={dialog?.edition ? undefined : 'A term, e.g. "2026/27", shared by every course.'}
        namePlaceholder="2026/27"
        initial={dialog?.edition ? { name: dialog.edition.name, slug: dialog.edition.slug } : undefined}
        pending={createEdition.isPending || updateEdition.isPending}
        submitLabel={dialog?.edition ? 'Save' : 'Create edition'}
        onSubmit={(values, done) => {
          const options = {
            onSuccess: () => {
              toast.success(dialog?.edition ? 'Edition saved.' : 'Edition created.')
              done()
            },
            onError: (err: unknown) => toast.error(errorMessage(err, 'Failed to save the edition.')),
          }
          if (dialog?.edition) updateEdition.mutate({ id: dialog.edition.id, ...values }, options)
          else createEdition.mutate(values, options)
        }}
      />
    </ListPage>
  )
}
