'use client'

import { BookOpenCheck, FileStack, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage, useCourses, useCreateCourse, useDeleteCourse, useRubrics, useUpdateCourse } from '../api/hooks'
import type { Course } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import NameSlugDialog from '../components/NameSlugDialog'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDate } from '../lib/date'
import { editionsForCourse } from '../lib/editions'

export default function CoursesPage() {
  const { data: courses, isLoading, error } = useCourses()
  const { data: rubrics } = useRubrics()
  const createCourse = useCreateCourse()
  const updateCourse = useUpdateCourse()
  const deleteCourse = useDeleteCourse()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<{ course?: Course } | null>(null)

  const rubricCount = (courseId: number) => rubrics?.filter((r) => r.course.id === courseId).length

  async function handleDelete(course: Course) {
    const ok = await confirm({
      title: `Delete course "${course.name}"?`,
      description: "Only a course without rubrics can be deleted. This can't be undone.",
      destructive: true,
    })
    if (!ok) return
    deleteCourse.mutate(course.id, {
      onSuccess: () => toast.success('Course deleted.'),
      onError: (err) => toast.error(errorMessage(err, 'Failed to delete the course.')),
    })
  }

  const columns: Column<Course>[] = [
    {
      id: 'name',
      header: 'Course',
      cell: (c) => (
        <PrimaryCell href={`/rubrics?course_id=${c.id}`} sub={c.slug}>
          {c.name}
        </PrimaryCell>
      ),
      sortValue: (c) => c.name,
    },
    {
      id: 'editions',
      header: 'Editions in use',
      cell: (c) => {
        const editions = rubrics ? editionsForCourse(rubrics, c.id) : []
        if (editions.length === 0) return <span className="text-muted-foreground">—</span>
        return (
          <div className="flex flex-wrap gap-1">
            {editions.map((edition) => (
              <Badge key={edition.id} variant="outline" asChild>
                <Link href={`/rubrics?course_id=${c.id}&edition_id=${edition.id}`}>{edition.name}</Link>
              </Badge>
            ))}
          </div>
        )
      },
    },
    {
      id: 'rubrics',
      header: 'Rubrics',
      cell: (c) => <span className="tabular-nums">{rubricCount(c.id) ?? '…'}</span>,
      sortValue: (c) => rubricCount(c.id) ?? 0,
      className: 'text-right w-24',
    },
    {
      id: 'created',
      header: 'Created',
      cell: (c) => <span className="text-muted-foreground">{formatDate(c.created_at)}</span>,
      sortValue: (c) => c.created_at,
      className: 'w-32',
    },
  ]

  return (
    <ListPage>
      <PageHeader
        title="Courses"
        description={
          <>
            A course is a subject, e.g. &ldquo;BDM&rdquo;, reused across years. Rubrics belong to a course; terms are{' '}
            <Link href="/editions" className="link">
              editions
            </Link>
            , shared by every course.
          </>
        }
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus />
            New course
          </Button>
        }
      />

      <DataTable
        rows={courses}
        columns={columns}
        rowKey={(c) => c.id}
        rowHref={(c) => `/rubrics?course_id=${c.id}`}
        loading={isLoading}
        error={error}
        search={{ placeholder: 'Search courses...', text: (c) => `${c.name} ${c.slug}` }}
        empty="No courses yet -- create the first one."
        actions={(c) => (
          <RowActions
            label={c.name}
            actions={[
              { label: 'Rubrics', icon: BookOpenCheck, href: `/rubrics?course_id=${c.id}` },
              { label: 'Submissions', icon: FileStack, href: `/?course_id=${c.id}` },
              { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ course: c }), separator: true },
              { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => handleDelete(c) },
            ]}
          />
        )}
      />

      <NameSlugDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog?.course ? 'Edit course' : 'New course'}
        description={
          dialog?.course ? 'Renaming a course keeps its rubrics.' : 'A subject, e.g. "BDM" -- not tied to a year.'
        }
        namePlaceholder="BDM"
        initial={dialog?.course ? { name: dialog.course.name, slug: dialog.course.slug } : undefined}
        pending={createCourse.isPending || updateCourse.isPending}
        submitLabel={dialog?.course ? 'Save' : 'Create course'}
        onSubmit={(values, done) => {
          const options = {
            onSuccess: () => {
              toast.success(dialog?.course ? 'Course saved.' : 'Course created.')
              done()
            },
            onError: (err: unknown) => toast.error(errorMessage(err, 'Failed to save the course.')),
          }
          if (dialog?.course) updateCourse.mutate({ id: dialog.course.id, ...values }, options)
          else createCourse.mutate(values, options)
        }}
      />
    </ListPage>
  )
}
