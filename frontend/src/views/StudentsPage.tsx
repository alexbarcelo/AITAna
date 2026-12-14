'use client'

import FileDropzone from '../components/form/FileDropzone'
import FormField from '../components/form/FormField'
import { FileStack, FileUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { toast } from 'sonner'
import {
  errorMessage,
  useCreateStudent,
  useDeleteStudent,
  useImportStudents,
  useStudents,
  useUpdateStudent,
} from '../api/hooks'
import { STUDENT_IMPORT_FORMAT_HINTS, STUDENT_IMPORT_FORMAT_LABELS } from '../api/types'
import type { Student, StudentImportFormat } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const IMPORT_FORMAT_OPTIONS = Object.keys(STUDENT_IMPORT_FORMAT_LABELS) as StudentImportFormat[]

export default function StudentsPage() {
  const { data: students, isLoading, error } = useStudents()
  const deleteStudent = useDeleteStudent()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<{ student?: Student } | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  async function handleDelete(student: Student) {
    const ok = await confirm({
      title: `Delete ${student.name}?`,
      description: `Student ${student.student_id} will be removed from the roster. Only a student without submissions can be deleted. This can't be undone.`,
      destructive: true,
    })
    if (!ok) return
    deleteStudent.mutate(student.id, {
      onSuccess: () => toast.success('Student deleted.'),
      onError: (err) => toast.error(errorMessage(err, 'Failed to delete the student.')),
    })
  }

  const columns: Column<Student>[] = [
    {
      id: 'name',
      header: 'Name',
      cell: (s) => <PrimaryCell href={`/?student_id=${s.id}`}>{s.name}</PrimaryCell>,
      sortValue: (s) => s.name,
    },
    {
      id: 'student_id',
      header: 'Student ID',
      cell: (s) => <span className="font-mono text-sm">{s.student_id}</span>,
      sortValue: (s) => s.student_id,
    },
    {
      id: 'username',
      header: 'Username',
      cell: (s) => <span className="text-muted-foreground">{s.username ?? '—'}</span>,
      sortValue: (s) => s.username,
    },
    {
      id: 'email',
      header: 'Email',
      cell: (s) => <span className="text-muted-foreground">{s.email ?? '—'}</span>,
      sortValue: (s) => s.email,
    },
  ]

  return (
    <ListPage>
      <PageHeader
        title="Students"
        description="The roster submissions are attributed to. Import a whole roster export, or add students one by one."
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <FileUp />
              Import roster
            </Button>
            <Button onClick={() => setEditing({})}>
              <Plus />
              New student
            </Button>
          </>
        }
      />

      <DataTable
        rows={students}
        columns={columns}
        rowKey={(s) => s.id}
        rowHref={(s) => `/?student_id=${s.id}`}
        loading={isLoading}
        error={error}
        initialSort={{ id: 'name' }}
        search={{
          placeholder: 'Search by name, ID or email...',
          text: (s) => `${s.name} ${s.student_id} ${s.email ?? ''} ${s.username ?? ''}`,
        }}
        empty="No students yet -- import a roster or add one."
        actions={(s) => (
          <RowActions
            label={s.name}
            actions={[
              { label: 'Submissions', icon: FileStack, href: `/?student_id=${s.id}` },
              { label: 'Edit', icon: Pencil, onSelect: () => setEditing({ student: s }), separator: true },
              { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => handleDelete(s) },
            ]}
          />
        )}
      />

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          {editing && <StudentForm student={editing.student} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg">
          {importOpen && <ImportForm onDone={() => setImportOpen(false)} />}
        </DialogContent>
      </Dialog>
    </ListPage>
  )
}

const studentSchema = z.object({
  student_id: z.string().trim().min(1, 'Enter the student ID.'),
  name: z.string().trim().min(1, 'Enter a name.'),
  email: z.union([z.literal(''), z.email('Enter a valid email.')]),
  username: z.string(),
})
type StudentValues = z.infer<typeof studentSchema>

function StudentForm({ student, onDone }: { student?: Student; onDone: () => void }) {
  const createStudent = useCreateStudent()
  const updateStudent = useUpdateStudent()
  const form = useForm<StudentValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      student_id: student?.student_id ?? '',
      name: student?.name ?? '',
      email: student?.email ?? '',
      username: student?.username ?? '',
    },
  })
  const pending = createStudent.isPending || updateStudent.isPending

  function onSubmit(v: StudentValues) {
    const options = {
      onSuccess: () => {
        toast.success(student ? 'Student saved.' : 'Student added.')
        onDone()
      },
      onError: (err: unknown) => toast.error(errorMessage(err, 'Failed to save the student.')),
    }
    if (student) {
      updateStudent.mutate(
        {
          id: student.id,
          student_id: v.student_id.trim(),
          name: v.name.trim(),
          email: v.email.trim() || null,
          username: v.username.trim() || null,
        },
        options,
      )
    } else {
      createStudent.mutate(
        { student_id: v.student_id.trim(), name: v.name.trim(), email: v.email.trim() || undefined },
        options,
      )
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{student ? 'Edit student' : 'New student'}</DialogTitle>
        <DialogDescription>
          {student ? 'Changes show up on every submission of this student.' : 'Add one student to the roster.'}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="student_id" label="Student ID">
          {({ field, id }) => <Input id={id} autoFocus className="font-mono" {...field} />}
        </FormField>
        <FormField control={form.control} name="name" label="Name">
          {({ field, id }) => <Input id={id} {...field} />}
        </FormField>
        <FormField control={form.control} name="email" label="Email">
          {({ field, id }) => <Input id={id} type="email" {...field} />}
        </FormField>
        {student && (
          <FormField control={form.control} name="username" label="Username">
            {({ field, id }) => <Input id={id} {...field} />}
          </FormField>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving...' : student ? 'Save' : 'Add student'}
        </Button>
      </DialogFooter>
    </form>
  )
}

const importSchema = z.object({
  format: z.enum(['atenea', 'learnsql']),
  file: z.instanceof(File, { message: 'Choose the roster file.' }).nullable(),
})
type ImportValues = z.infer<typeof importSchema>

function ImportForm({ onDone }: { onDone: () => void }) {
  const importStudents = useImportStudents()
  const form = useForm<ImportValues>({
    resolver: zodResolver(importSchema.refine((v) => v.file, { path: ['file'], message: 'Choose the roster file.' })),
    defaultValues: { format: IMPORT_FORMAT_OPTIONS[0], file: null },
  })
  const format = useWatch({ control: form.control, name: 'format' })

  function onSubmit(v: ImportValues) {
    if (!v.file) return
    importStudents.mutate(
      { file: v.file, format: v.format },
      {
        onSuccess: (result) => {
          toast.success(`Roster imported: ${result.created} created, ${result.updated} updated.`)
          onDone()
        },
        onError: (err) => toast.error(errorMessage(err, 'Import failed.')),
      },
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Import roster</DialogTitle>
        <DialogDescription>
          Create or update several students at once. An existing student (matched by student ID) has its
          name/username/email overwritten with the file&apos;s values.
        </DialogDescription>
      </DialogHeader>
      <FormField control={form.control} name="format" label="Format" hint={STUDENT_IMPORT_FORMAT_HINTS[format]}>
        {({ field, id }) => (
          <Select
            value={field.value}
            onValueChange={(v) => {
              field.onChange(v)
              form.resetField('file', { defaultValue: null })
            }}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {IMPORT_FORMAT_OPTIONS.map((f) => (
                <SelectItem key={f} value={f}>
                  {STUDENT_IMPORT_FORMAT_LABELS[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField control={form.control} name="file" label={format === 'learnsql' ? 'ODS or CSV file' : 'CSV file'}>
        {({ field, id }) => (
          <FileDropzone
            key={format}
            id={id}
            file={field.value}
            onChange={field.onChange}
            extensions={format === 'learnsql' ? ['.ods', '.csv'] : ['.csv']}
          />
        )}
      </FormField>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={importStudents.isPending}>
          {importStudents.isPending ? 'Importing...' : 'Import'}
        </Button>
      </DialogFooter>
    </form>
  )
}
