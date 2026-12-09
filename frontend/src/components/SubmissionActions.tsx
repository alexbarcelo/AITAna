'use client'

import { Download, ExternalLink, FileText, Pencil, RefreshCw, Scissors, Trash2, UserRoundCheck } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { API_URL } from '../api/client'
import { errorMessage, useDeleteSubmission, useRegradeSubmission } from '../api/hooks'
import { FORMAT_FILE_INFO, IN_PROGRESS_STATUSES, SEGMENTED_FORMATS, submissionName } from '../api/types'
import type { Submission } from '../api/types'
import { useConfirm } from './ConfirmDialog'
import MatchStudentDialog from './MatchStudentDialog'
import RenameLabelDialog from './RenameLabelDialog'
import RowActions, { type RowAction } from './RowActions'

/** Regrade with a confirmation when the submission is still in progress (it
 * may be a lost job that will never finish, so it's not a hard block). */
export function useRegradeSubmissionAction() {
  const regrade = useRegradeSubmission()
  const confirm = useConfirm()
  return {
    isPending: regrade.isPending,
    run: async (submission: Submission) => {
      if (
        IN_PROGRESS_STATUSES.includes(submission.status) &&
        !(await confirm({
          title: 'Re-grade anyway?',
          description: 'This submission is still in progress (or stuck if its job was lost).',
          confirmLabel: 'Re-grade',
        }))
      )
        return
      regrade.mutate(submission.id, {
        onSuccess: () => toast.success('Queued for re-grading.'),
        onError: (err) => toast.error(errorMessage(err, 'Failed to trigger re-grading.')),
      })
    },
  }
}

/** Deletes one submission (with its stored file and grading traces) after a
 * confirmation naming it. An in-progress one is deleted with `force` -- it
 * may be a lost job that will never finish. */
export function useDeleteSubmissionAction() {
  const deleteSubmission = useDeleteSubmission()
  const confirm = useConfirm()
  return async (submission: Submission, onDeleted?: () => void) => {
    const inProgress = IN_PROGRESS_STATUSES.includes(submission.status)
    const ok = await confirm({
      title: 'Delete this submission?',
      description: `The submission of "${submissionName(submission) ?? 'Unmatched'}" for "${submission.rubric.title}" ${
        inProgress
          ? 'is still being processed (or stuck if its job was lost). '
          : 'will be removed with its file and grades. '
      }This can't be undone.`,
      destructive: true,
    })
    if (!ok) return
    deleteSubmission.mutate(
      { submissionId: submission.id, force: inProgress },
      {
        onSuccess: () => {
          toast.success('Submission deleted.')
          onDeleted?.()
        },
        onError: (err) => toast.error(errorMessage(err, 'Failed to delete this submission.')),
      },
    )
  }
}

/**
 * Every per-submission action, as the row/header `⋯` menu: open, segment,
 * regrade, downloads, attribution (match student / rename label), delete.
 */
export default function SubmissionActions({
  submission,
  onDeleted,
  inDetail = false,
}: {
  submission: Submission
  onDeleted?: () => void
  /** On the submission page itself: no "Open", downloads are header buttons there. */
  inDetail?: boolean
}) {
  const [matchOpen, setMatchOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const regrade = useRegradeSubmissionAction()
  const deleteSubmission = useDeleteSubmissionAction()
  const fileInfo = FORMAT_FILE_INFO[submission.rubric.format]
  const segmented = SEGMENTED_FORMATS.includes(submission.rubric.format)
  const labelled = Boolean(submission.label && !submission.student)

  const actions: RowAction[] = [
    { label: 'Open', icon: ExternalLink, href: `/submissions/${submission.id}`, hidden: inDetail },
    {
      label: 'Edit segmentation',
      icon: Scissors,
      href: `/submissions/${submission.id}/segments`,
      hidden: !segmented || !submission.document,
    },
    {
      label: 'Re-grade',
      icon: RefreshCw,
      onSelect: () => regrade.run(submission),
      disabled: regrade.isPending,
      title: 'Re-extract the file and replace the LLM grades/feedback (manual grades are kept)',
    },
    {
      label: labelled ? 'Rename label' : submission.student ? 'Change student' : 'Match student',
      icon: labelled ? Pencil : UserRoundCheck,
      onSelect: () => (labelled ? setRenameOpen(true) : setMatchOpen(true)),
    },
    {
      label: `Download ${fileInfo.fileLabel}`,
      icon: Download,
      download: `${API_URL}/submissions/${submission.id}/file`,
      separator: true,
      hidden: inDetail,
    },
    {
      label: 'Download original',
      icon: Download,
      download: `${API_URL}/submissions/${submission.id}/original`,
      hidden: inDetail || !submission.original_object_key,
    },
    {
      label: 'Feedback report',
      icon: FileText,
      download: `${API_URL}/submissions/${submission.id}/feedback.html`,
      hidden: inDetail,
    },
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => deleteSubmission(submission, onDeleted) },
  ]

  return (
    <>
      <RowActions actions={actions} label="Submission" />
      <MatchStudentDialog
        submissionId={submission.id}
        currentStudentId={submission.student?.student_id}
        open={matchOpen}
        onOpenChange={setMatchOpen}
      />
      {submission.label && (
        <RenameLabelDialog
          submissionId={submission.id}
          currentLabel={submission.label}
          open={renameOpen}
          onOpenChange={setRenameOpen}
        />
      )}
    </>
  )
}
