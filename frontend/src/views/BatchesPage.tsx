'use client'

import { Download, FileStack, LayoutGrid, RefreshCw, Scissors, Trash2, Upload } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { API_URL } from '../api/client'
import {
  ApiError,
  errorMessage,
  useBatches,
  useCreateBatch,
  useDeleteBatch,
  useEditions,
  useRegradeBatch,
  useRubrics,
  useSuggestBatchSegments,
} from '../api/hooks'
import { BATCH_TYPE_LABELS, SEGMENTED_FORMATS } from '../api/types'
import type { Batch, BatchType } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { PrimaryCell, type Column } from '../components/DataTable'
import Field from '../components/Field'
import LlmSegmentationCheckbox from '../components/LlmSegmentationCheckbox'
import PageHeader from '../components/PageHeader'
import RowActions, { type RowAction } from '../components/RowActions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { formatDateTime } from '../lib/date'
import { parseId } from '../lib/ids'

const BATCH_TYPE_OPTIONS = Object.keys(BATCH_TYPE_LABELS) as BatchType[]

/** Batch row/header actions shared by this page and the batch-filtered submissions list. */
export function useBatchActions() {
  const deleteBatch = useDeleteBatch()
  const regrade = useRegradeBatch()
  const suggest = useSuggestBatchSegments()
  const confirm = useConfirm()

  async function remove(batch: Batch, onDeleted?: () => void) {
    const ok = await confirm({
      title: 'Delete this batch?',
      description: `The batch for "${batch.rubric.title}" (${batch.edition.name}, uploaded ${formatDateTime(batch.created_at)}) and all ${batch.item_count} of its submissions will be deleted. This can't be undone.`,
      destructive: true,
    })
    if (!ok) return
    const done = {
      onSuccess: () => {
        toast.success('Batch deleted.')
        onDeleted?.()
      },
    }
    deleteBatch.mutate(
      { batchId: batch.id },
      {
        ...done,
        onError: async (err) => {
          // 409: some submissions are still being processed. Lost jobs never
          // finish, so offer to delete anyway instead of a dead end.
          if (err instanceof ApiError && err.status === 409) {
            const force = await confirm({
              title: 'Delete anyway?',
              description:
                'Some submissions in this batch are still being processed (or stuck if their jobs were lost).',
              destructive: true,
              confirmLabel: 'Delete anyway',
            })
            if (force)
              deleteBatch.mutate(
                { batchId: batch.id, force: true },
                { ...done, onError: (e) => toast.error(errorMessage(e, 'Failed to delete this batch.')) },
              )
            return
          }
          toast.error(errorMessage(err, 'Failed to delete this batch.'))
        },
      },
    )
  }

  async function regradeAll(batch: Batch) {
    const ok = await confirm({
      title: `Re-grade all ${batch.item_count} submissions?`,
      description:
        'Every file is re-extracted and re-graded; existing LLM grades are replaced (manual grades are kept).',
      confirmLabel: 'Re-grade',
    })
    if (!ok) return
    regrade.mutate(batch.id, {
      onSuccess: () => toast.success('Batch queued for re-grading.'),
      onError: (err) => toast.error(errorMessage(err, 'Failed to trigger re-grading.')),
    })
  }

  function suggestSegments(batch: Batch) {
    suggest.mutate(batch.id, {
      onSuccess: (result) =>
        toast.success(
          `Asked for a segmentation of ${(result as { suggested?: number })?.suggested ?? 0} submission(s).`,
        ),
      onError: (err) => toast.error(errorMessage(err, 'Failed to request segmentation suggestions.')),
    })
  }

  return { remove, regradeAll, suggestSegments }
}

export function batchActionItems(
  batch: Batch,
  actions: ReturnType<typeof useBatchActions>,
  { inList = true, onDeleted }: { inList?: boolean; onDeleted?: () => void } = {},
): RowAction[] {
  return [
    { label: 'Submissions', icon: FileStack, href: `/?batch_id=${batch.id}`, hidden: !inList },
    { label: 'Grading overview', icon: LayoutGrid, href: `/?batch_id=${batch.id}&overview=1`, hidden: !inList },
    { label: 'Re-grade all', icon: RefreshCw, onSelect: () => actions.regradeAll(batch) },
    {
      label: 'Suggest segmentation',
      icon: Scissors,
      onSelect: () => actions.suggestSegments(batch),
      hidden: !SEGMENTED_FORMATS.includes(batch.rubric.format),
      title: 'Ask the active model for a segmentation of every submission that has none yet',
    },
    {
      label: 'Feedback reports (zip)',
      icon: Download,
      download: `${API_URL}/batches/${batch.id}/feedback.zip`,
      separator: true,
    },
    { label: 'Delete batch', icon: Trash2, destructive: true, onSelect: () => actions.remove(batch, onDeleted) },
  ]
}

export default function BatchesPage() {
  const { data: batches, isLoading, error } = useBatches()
  const actions = useBatchActions()
  const [uploading, setUploading] = useState(false)

  const columns: Column<Batch>[] = [
    {
      id: 'rubric',
      header: 'Rubric',
      cell: (b) => (
        <PrimaryCell href={`/?batch_id=${b.id}`} sub={b.original_filename ?? undefined}>
          {b.rubric.title}
        </PrimaryCell>
      ),
      sortValue: (b) => b.rubric.title,
    },
    { id: 'edition', header: 'Edition', cell: (b) => b.edition.name, sortValue: (b) => b.edition.name },
    {
      id: 'type',
      header: 'Type',
      cell: (b) => <span className="text-muted-foreground">{BATCH_TYPE_LABELS[b.type]}</span>,
    },
    {
      id: 'items',
      header: 'Submissions',
      cell: (b) => <span className="tabular-nums">{b.item_count}</span>,
      sortValue: (b) => b.item_count,
      className: 'text-right',
    },
    {
      id: 'uploaded',
      header: 'Uploaded',
      cell: (b) => <span className="text-muted-foreground">{formatDateTime(b.created_at)}</span>,
      sortValue: (b) => b.created_at,
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batches"
        description="A whole assignment's submissions, uploaded from one zip (e.g. Moodle's “download all submissions”)."
        actions={
          <Button onClick={() => setUploading(true)}>
            <Upload />
            Upload batch
          </Button>
        }
      />

      <DataTable
        rows={batches}
        columns={columns}
        rowKey={(b) => b.id}
        rowHref={(b) => `/?batch_id=${b.id}`}
        loading={isLoading}
        error={error}
        initialSort={{ id: 'uploaded', desc: true }}
        search={{
          placeholder: 'Search batches...',
          text: (b) => `${b.rubric.title} ${b.edition.name} ${b.original_filename ?? ''}`,
        }}
        empty="No batches uploaded yet."
        actions={(b) => <RowActions label="Batch" actions={batchActionItems(b, actions)} />}
      />

      <Dialog open={uploading} onOpenChange={setUploading}>
        <DialogContent className="sm:max-w-xl">
          {uploading && <UploadBatchForm onDone={() => setUploading(false)} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function UploadBatchForm({ onDone }: { onDone: () => void }) {
  const { data: rubrics } = useRubrics()
  const { data: editions } = useEditions()
  const createBatch = useCreateBatch()
  const router = useRouter()

  const [rubricId, setRubricId] = useState('')
  const [editionId, setEditionId] = useState('')
  const [type, setType] = useState<BatchType>(BATCH_TYPE_OPTIONS[0])
  const [file, setFile] = useState<File | null>(null)
  const [llmSegmentation, setLlmSegmentation] = useState(true)
  const [matchStudents, setMatchStudents] = useState(true)

  // Same "rubric's own edition, else the uploader must pick one" logic as a
  // single upload -- a batch asks for exactly the same two things.
  const selectedRubric = rubrics?.find((r) => String(r.id) === rubricId)
  const fixedEdition = selectedRubric?.edition ?? null
  const needsExplicitEdition = Boolean(selectedRubric) && !fixedEdition
  const canSubmit = Boolean(file && rubricId && (fixedEdition || editionId))
  const segmented = Boolean(selectedRubric && SEGMENTED_FORMATS.includes(selectedRubric.format))

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit || !file) return
    createBatch.mutate(
      {
        file,
        rubricId: Number(rubricId),
        type,
        editionId: needsExplicitEdition ? parseId(editionId) : undefined,
        llmSegmentation,
        matchStudents,
      },
      {
        onSuccess: (result) => {
          const segmentedBatch = SEGMENTED_FORMATS.includes(result.batch.rubric.format)
          toast.success(
            `${result.created} submission(s) created and queued for ${
              segmentedBatch ? 'conversion -- review each segmentation before grading' : 'grading'
            }.`,
            {
              action: { label: 'Open', onClick: () => router.push(`/?batch_id=${result.batch.id}`) },
            },
          )
          onDone()
        },
        onError: (err) => toast.error(errorMessage(err, 'Upload failed.')),
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Upload a batch</DialogTitle>
        <DialogDescription>
          A zip with one folder per submission, all graded against the same rubric. Folder names are matched to roster
          students by name; turn that off for group projects to label each submission by its folder name instead.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Rubric">
          <Select
            value={rubricId}
            onValueChange={(v) => {
              setRubricId(v)
              setEditionId('')
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a rubric" />
            </SelectTrigger>
            <SelectContent>
              {rubrics?.map((rubric) => (
                <SelectItem key={rubric.id} value={String(rubric.id)}>
                  {rubric.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          label="Edition"
          hint={selectedRubric && !fixedEdition ? 'This rubric is reusable: pick the term.' : undefined}
        >
          {fixedEdition ? (
            <Input disabled value={fixedEdition.name} />
          ) : (
            <Select value={editionId} onValueChange={setEditionId} disabled={!selectedRubric}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={selectedRubric ? 'Select an edition' : 'Pick a rubric first'} />
              </SelectTrigger>
              <SelectContent>
                {editions?.map((edition) => (
                  <SelectItem key={edition.id} value={String(edition.id)}>
                    {edition.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Zip layout">
          <Select value={type} onValueChange={(v) => setType(v as BatchType)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BATCH_TYPE_OPTIONS.map((t) => (
                <SelectItem key={t} value={t}>
                  {BATCH_TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Zip file" htmlFor="batch-zip">
          <Input
            id="batch-zip"
            required
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
      </div>
      <div className="flex items-start gap-3">
        <Checkbox id="match-students" checked={matchStudents} onCheckedChange={(v) => setMatchStudents(v === true)} />
        <div className="space-y-1">
          <Label htmlFor="match-students">Match folders to roster students</Label>
          <p className="text-xs text-muted-foreground">
            Uncheck to label each submission by its folder name (e.g. group projects).{' '}
            <Link href="/students" className="link">
              Roster
            </Link>
          </p>
        </div>
      </div>
      {segmented && <LlmSegmentationCheckbox checked={llmSegmentation} onChange={setLlmSegmentation} />}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit || createBatch.isPending}>
          {createBatch.isPending ? 'Uploading...' : 'Upload batch'}
        </Button>
      </DialogFooter>
    </form>
  )
}
