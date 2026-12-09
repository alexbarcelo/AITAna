'use client'

import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage, useSetSubmissionStudent, useStudents } from '../api/hooks'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Sets (or corrects) which student a submission belongs to. Opened from the
 * submission's actions menu -- most useful for a batch-created submission
 * whose folder name didn't auto-match anyone (see `_match_student` in
 * `api/routers/batches.py`), but works for any submission.
 */
export default function MatchStudentDialog({
  submissionId,
  currentStudentId,
  open,
  onOpenChange,
}: {
  submissionId: number
  currentStudentId?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data: students } = useStudents()
  const setStudent = useSetSubmissionStudent()

  function pick(studentId: number) {
    setStudent.mutate(
      { submissionId, studentId },
      {
        onSuccess: () => {
          toast.success('Student matched.')
          onOpenChange(false)
        },
        onError: (err) => toast.error(errorMessage(err, 'Failed to set the student.')),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>Match to a student</DialogTitle>
          <DialogDescription>Pick the roster student this submission belongs to.</DialogDescription>
        </DialogHeader>
        <Command className="border-t">
          <CommandInput placeholder="Search by name or student ID..." autoFocus />
          <CommandList className="max-h-80">
            <CommandEmpty>No students found.</CommandEmpty>
            {students?.map((s) => (
              <CommandItem
                key={s.id}
                value={`${s.name} ${s.student_id}`}
                onSelect={() => pick(s.id)}
                disabled={setStudent.isPending}
              >
                <Check className={`size-4 ${s.student_id === currentStudentId ? 'opacity-100' : 'opacity-0'}`} />
                <span className="flex-1">{s.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{s.student_id}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
