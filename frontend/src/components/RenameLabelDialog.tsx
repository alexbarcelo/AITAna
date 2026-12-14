'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { errorMessage, useSetSubmissionLabel } from '../api/hooks'
import FormField from './form/FormField'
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

/** Renames a labelled submission's `label` (e.g. a typo in a group name). */
export default function RenameLabelDialog({
  submissionId,
  currentLabel,
  open,
  onOpenChange,
}: {
  submissionId: number
  currentLabel: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Remounted on every open, so the field starts from the current label. */}
        {open && (
          <RenameForm submissionId={submissionId} currentLabel={currentLabel} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RenameForm({
  submissionId,
  currentLabel,
  onDone,
}: {
  submissionId: number
  currentLabel: string
  onDone: () => void
}) {
  const setLabel = useSetSubmissionLabel()
  const form = useForm<{ label: string }>({
    resolver: zodResolver(z.object({ label: z.string().trim().min(1, 'Enter a label.') })),
    defaultValues: { label: currentLabel },
  })

  function onSubmit({ label }: { label: string }) {
    const trimmed = label.trim()
    if (trimmed === currentLabel) return onDone()
    setLabel.mutate(
      { submissionId, label: trimmed },
      { onSuccess: onDone, onError: (err) => toast.error(errorMessage(err, 'Failed to rename.')) },
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Rename identifier</DialogTitle>
        <DialogDescription>The label this submission is shown under (e.g. a group name).</DialogDescription>
      </DialogHeader>
      <FormField control={form.control} name="label" label="Label">
        {({ field, id }) => <Input id={id} autoFocus placeholder="e.g. Group 3" {...field} />}
      </FormField>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={setLabel.isPending}>
          {setLabel.isPending ? 'Saving...' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}
