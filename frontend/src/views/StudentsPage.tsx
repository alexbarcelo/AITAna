'use client'

import { FileStack, FileUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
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
import { Label } from '@/components/ui/label'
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
    <div className="space-y-6">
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
    </div>
  )
}

function StudentForm({ student, onDone }: { student?: Student; onDone: () => void }) {
  const createStudent = useCreateStudent()
  const updateStudent = useUpdateStudent()
  const [studentId, setStudentId] = useState(student?.student_id ?? '')
  const [name, setName] = useState(student?.name ?? '')
  const [email, setEmail] = useState(student?.email ?? '')
  const [username, setUsername] = useState(student?.username ?? '')
  const pending = createStudent.isPending || updateStudent.isPending

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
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
          student_id: studentId.trim(),
          name: name.trim(),
          email: email.trim() || null,
          username: username.trim() || null,
        },
        options,
      )
    } else {
      createStudent.mutate(
        { student_id: studentId.trim(), name: name.trim(), email: email.trim() || undefined },
        options,
      )
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{student ? 'Edit student' : 'New student'}</DialogTitle>
        <DialogDescription>
          {student ? 'Changes show up on every submission of this student.' : 'Add one student to the roster.'}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="student-id">Student ID</Label>
          <Input
            id="student-id"
            required
            autoFocus
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="font-mono"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="student-name">Name</Label>
          <Input id="student-name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="student-email">Email</Label>
          <Input id="student-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {student && (
          <div className="space-y-2">
            <Label htmlFor="student-username">Username</Label>
            <Input id="student-username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !studentId.trim() || !name.trim()}>
          {pending ? 'Saving...' : student ? 'Save' : 'Add student'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const importStudents = useImportStudents()
  const [file, setFile] = useState<File | null>(null)
  const [format, setFormat] = useState<StudentImportFormat>(IMPORT_FORMAT_OPTIONS[0])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return
    importStudents.mutate(
      { file, format },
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Import roster</DialogTitle>
        <DialogDescription>
          Create or update several students at once. An existing student (matched by student ID) has its
          name/username/email overwritten with the file&apos;s values.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label>Format</Label>
        <Select value={format} onValueChange={(v) => setFormat(v as StudentImportFormat)}>
          <SelectTrigger className="w-full">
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
        <p className="text-xs text-muted-foreground">{STUDENT_IMPORT_FORMAT_HINTS[format]}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="roster-file">{format === 'learnsql' ? 'ODS or CSV file' : 'CSV file'}</Label>
        <Input
          id="roster-file"
          required
          type="file"
          accept={
            format === 'learnsql'
              ? '.ods,.csv,application/vnd.oasis.opendocument.spreadsheet,text/csv'
              : '.csv,text/csv'
          }
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={importStudents.isPending || !file}>
          {importStudents.isPending ? 'Importing...' : 'Import'}
        </Button>
      </DialogFooter>
    </form>
  )
}
