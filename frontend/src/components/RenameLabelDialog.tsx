'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage, useSetSubmissionLabel } from '../api/hooks'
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
  const [label, setLabelText] = useState(currentLabel)
  const trimmed = label.trim()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!trimmed) return
    if (trimmed === currentLabel) return onDone()
    setLabel.mutate(
      { submissionId, label: trimmed },
      { onSuccess: onDone, onError: (err) => toast.error(errorMessage(err, 'Failed to rename.')) },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Rename identifier</DialogTitle>
        <DialogDescription>The label this submission is shown under (e.g. a group name).</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="submission-label">Label</Label>
        <Input
          id="submission-label"
          autoFocus
          value={label}
          onChange={(e) => setLabelText(e.target.value)}
          placeholder="e.g. Group 3"
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!trimmed || setLabel.isPending}>
          {setLabel.isPending ? 'Saving...' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}
