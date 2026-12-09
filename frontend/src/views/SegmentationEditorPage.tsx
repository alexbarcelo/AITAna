'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { API_URL } from '../api/client'
import {
  errorMessage,
  useSaveSegments,
  useSubmission,
  useSubmissionDocument,
  useSubmissions,
  useSuggestSegments,
} from '../api/hooks'
import type { AnswerSegment, Question, Submission } from '../api/types'
import { IN_PROGRESS_STATUSES, submissionName } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import StatusBadge from '../components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { parseId } from '../lib/ids'

/**
 * Side-by-side editor for a generic document's segmentation (AGENTS.md
 * "Generic-document submissions"): the PDF (a .docx upload was already
 * converted to one) on the left, the Markdown it was converted to on
 * the right -- numbered lines, exactly what the grading LLM will see. Pick a
 * question, click the line where its answer starts (shift-click: where it
 * ends, to leave out dead lines). Segments are line numbers into that
 * Markdown, same as the backend stores them.
 */

// Literal class names (Tailwind only generates classes it can see verbatim).
const COLORS = [
  { bg: 'bg-sky-50 dark:bg-sky-950/60', border: 'border-sky-400', dot: 'bg-sky-400' },
  { bg: 'bg-amber-50 dark:bg-amber-950/60', border: 'border-amber-400', dot: 'bg-amber-400' },
  { bg: 'bg-emerald-50 dark:bg-emerald-950/60', border: 'border-emerald-400', dot: 'bg-emerald-400' },
  { bg: 'bg-rose-50 dark:bg-rose-950/60', border: 'border-rose-400', dot: 'bg-rose-400' },
  { bg: 'bg-violet-50 dark:bg-violet-950/60', border: 'border-violet-400', dot: 'bg-violet-400' },
  { bg: 'bg-lime-50 dark:bg-lime-950/60', border: 'border-lime-500', dot: 'bg-lime-500' },
  { bg: 'bg-orange-50 dark:bg-orange-950/60', border: 'border-orange-400', dot: 'bg-orange-400' },
  { bg: 'bg-teal-50 dark:bg-teal-950/60', border: 'border-teal-400', dot: 'bg-teal-400' },
]

/** `undefined` = not decided yet; `start: null` = not answered. */
type Draft = Record<string, { start: number | null; end: number | null } | undefined>

function draftFrom(segments: AnswerSegment[] | null | undefined): Draft {
  const draft: Draft = {}
  for (const s of segments ?? []) draft[s.question_id] = { start: s.start_line ?? null, end: s.end_line ?? null }
  return draft
}

function draftToSegments(draft: Draft, questions: Question[]): AnswerSegment[] {
  return questions.flatMap((q) => {
    const d = draft[q.id]
    return d ? [{ question_id: q.id, start_line: d.start, end_line: d.start === null ? null : d.end }] : []
  })
}

/** Mirrors the backend's `resolve_segments`: implicit end = line before the
 * next start (or the last line). Returns `{questionId: [start, end]}`. */
function resolveSpans(draft: Draft, lineCount: number): Map<string, [number, number]> {
  const placed = Object.entries(draft)
    .filter((e): e is [string, { start: number; end: number | null }] => e[1] != null && e[1].start !== null)
    .sort((a, b) => a[1].start - b[1].start)
  const spans = new Map<string, [number, number]>()
  placed.forEach(([qid, d], i) => {
    const end = d.end ?? (i + 1 < placed.length ? placed[i + 1][1].start - 1 : lineCount)
    spans.set(qid, [d.start, end])
  })
  return spans
}

const IMAGE_LINE_RE = /!\[[^\]]*\]\((img-[^)\s]+)\)/

export default function SegmentationEditorPage() {
  const { id } = useParams<{ id: string }>()
  const { data: submission, isLoading, error } = useSubmission(parseId(id))
  const { data: document } = useSubmissionDocument(parseId(id), Boolean(submission?.document))

  if (isLoading) return <Skeleton className="h-40 w-full" />
  if (error || !submission) return <p className="text-sm text-destructive">Failed to load this submission.</p>
  if (!submission.document) {
    return (
      <div className="space-y-2">
        <StatusBadge status={submission.status} />
        <p className="text-sm text-muted-foreground">
          {IN_PROGRESS_STATUSES.includes(submission.status)
            ? 'The PDF is being converted -- this page refreshes automatically.'
            : (submission.error ?? 'This submission has no converted document.')}
        </p>
      </div>
    )
  }
  if (!document) return <Skeleton className="h-[60vh] w-full" />

  return (
    <Editor
      submission={submission}
      markdown={document.markdown}
      pageStarts={document.page_start_lines}
      images={document.images}
    />
  )
}

function Editor({
  submission,
  markdown,
  pageStarts,
  images,
}: {
  submission: Submission
  markdown: string
  pageStarts: number[]
  images: { index: number; name: string; line: number }[]
}) {
  const router = useRouter()
  const confirm = useConfirm()
  const saveSegments = useSaveSegments()
  const suggest = useSuggestSegments()
  const { data: batchSubmissions } = useSubmissions(submission.batch_id ? { batch_id: submission.batch_id } : undefined)

  const questions = submission.rubric.questions
  const lines = useMemo(() => markdown.split('\n'), [markdown])
  const imageIndexByName = useMemo(() => new Map(images.map((img) => [img.name, img.index])), [images])
  const colorOf = useMemo(() => new Map(questions.map((q, i) => [q.id, COLORS[i % COLORS.length]])), [questions])

  // Re-initialize the draft whenever the server's segments change (e.g. an
  // LLM suggestion just finished) -- adjusting state during render, keyed by
  // `segmented_at`, rather than in an effect.
  const serverKey = `${submission.segmented_at ?? ''}|${submission.status}`
  const [loadedKey, setLoadedKey] = useState(serverKey)
  const [draft, setDraft] = useState<Draft>(() => draftFrom(submission.segments))
  const [dirty, setDirty] = useState(false)
  if (serverKey !== loadedKey) {
    setLoadedKey(serverKey)
    if (!dirty || submission.segmentation_source === 'llm') {
      setDraft(draftFrom(submission.segments))
      setDirty(false)
    }
  }

  const [active, setActive] = useState<string>(questions.find((q) => !draft[q.id])?.id ?? questions[0]?.id ?? '')
  const [pdfPage, setPdfPage] = useState(1)
  const [hint, setHint] = useState<string | null>(null)

  const busy = IN_PROGRESS_STATUSES.includes(submission.status)
  const spans = resolveSpans(draft, lines.length)
  const firstStart = Math.min(...[...spans.values()].map(([s]) => s), Infinity)
  const lineOwner = new Map<number, string>()
  for (const [qid, [start, end]] of spans) for (let l = start; l <= end; l++) lineOwner.set(l, qid)
  const undecided = questions.filter((q) => !draft[q.id])
  const overlaps = [...spans.entries()]
    .sort((a, b) => a[1][0] - b[1][0])
    .some(([, [, end]], i, arr) => i + 1 < arr.length && end >= arr[i + 1][1][0])

  const pageOfLine = (line: number) => {
    let page = 1
    pageStarts.forEach((start, i) => {
      if (start <= line) page = i + 1
    })
    return page
  }

  function update(qid: string, value: Draft[string]) {
    setDraft((d) => ({ ...d, [qid]: value }))
    setDirty(true)
    setHint(null)
  }

  function handleLineClick(line: number, shift: boolean) {
    setPdfPage(pageOfLine(line))
    if (!active) return
    const current = draft[active]
    if (shift) {
      if (!current || current.start === null || line < current.start) {
        setHint('Shift-click sets where the answer ends -- set its start first, and pick a line after it.')
        return
      }
      update(active, { start: current.start, end: line })
      return
    }
    // A line starts at most one answer: take it away from whoever had it.
    const next: Draft = { ...draft }
    for (const [qid, d] of Object.entries(next)) if (qid !== active && d?.start === line) next[qid] = undefined
    next[active] = { start: line, end: current?.end != null && current.end >= line ? current.end : null }
    setDraft(next)
    setDirty(true)
    setHint(null)
    // Move on to the next question nobody placed yet -- the usual flow is
    // clicking through the answers top to bottom.
    const following = questions.find((q) => q.id !== active && !next[q.id])
    if (following) setActive(following.id)
  }

  const nextInBatch = (() => {
    if (!batchSubmissions) return null
    const idx = batchSubmissions.findIndex((s) => s.id === submission.id)
    const ordered = [...batchSubmissions.slice(idx + 1), ...batchSubmissions.slice(0, Math.max(idx, 0))]
    return ordered.find((s) => s.id !== submission.id && s.status === 'awaiting_segmentation') ?? null
  })()

  function save(grade: boolean, goNext = false) {
    saveSegments.mutate(
      { submissionId: submission.id, segments: draftToSegments(draft, questions), grade },
      {
        onSuccess: () => {
          setDirty(false)
          if (!grade) toast.success('Segmentation saved.')
          if (goNext && nextInBatch) router.push(`/submissions/${nextInBatch.id}/segments`)
          else if (grade) router.push(`/submissions/${submission.id}`)
        },
      },
    )
  }

  const saveError = saveSegments.error ? errorMessage(saveSegments.error, 'Saving failed.') : null
  const canGrade = undecided.length === 0 && !overlaps && !busy

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl">
            <Link href={`/submissions/${submission.id}`} className="link">
              {submissionName(submission) ?? 'Unmatched'}
            </Link>{' '}
            &middot; {submission.rubric.title} &middot; segmentation
          </h1>
          <p className="text-xs text-muted-foreground">
            Pick a question, then click the line where its answer starts. Shift-click sets where it ends (to leave out
            dead lines). Greyed lines are not graded.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={submission.status} />
          {submission.segmentation_source === 'llm' && !dirty && (
            <span className="text-xs text-primary" title="Suggested by the LLM, not reviewed yet">
              LLM suggestion
            </span>
          )}
          {dirty && <span className="text-xs text-warning">unsaved changes</span>}
          <Button
            variant="outline"
            onClick={async () => {
              if (
                dirty &&
                !(await confirm({
                  title: 'Replace your changes?',
                  description: 'Your unsaved segmentation is replaced with an LLM suggestion.',
                  confirmLabel: 'Ask the LLM',
                }))
              )
                return
              suggest.mutate(submission.id, {
                onError: (err) => toast.error(errorMessage(err, 'Failed to ask for a suggestion.')),
              })
            }}
            disabled={busy || suggest.isPending}
            title="Ask the active model where each answer starts (replaces the current segmentation)"
          >
            {submission.status === 'segmenting' ? 'LLM is working...' : 'Suggest with LLM'}
          </Button>
          <Button
            variant="outline"
            onClick={() => save(false)}
            disabled={busy || saveSegments.isPending}
            title="Save without grading -- the submission stays waiting for segmentation"
          >
            Save
          </Button>
          <Button
            variant={nextInBatch ? 'outline' : 'default'}
            onClick={() => save(true)}
            disabled={!canGrade || saveSegments.isPending}
            title={undecided.length ? `Still to place: ${undecided.map((q) => q.title).join(', ')}` : 'Save and grade'}
          >
            {submission.status === 'graded' ? 'Save & re-grade' : 'Save & grade'}
          </Button>
          {nextInBatch && (
            <Button
              onClick={() => save(true, true)}
              disabled={!canGrade || saveSegments.isPending}
              title="Save, grade, and open the next submission of this batch still waiting for segmentation"
            >
              Save & grade, next
            </Button>
          )}
        </div>
      </div>

      {(hint || saveError || submission.error || overlaps) && (
        <p className="rounded-md bg-destructive/10 px-3 py-1.5 text-sm text-destructive">
          {hint ??
            saveError ??
            (overlaps ? 'Two answers overlap -- an end line is past where the next answer starts.' : submission.error)}
        </p>
      )}

      {/* Question strip */}
      <div className="flex flex-wrap gap-2">
        {questions.map((q) => {
          const d = draft[q.id]
          const span = spans.get(q.id)
          const color = colorOf.get(q.id)!
          const isActive = q.id === active
          return (
            <div
              key={q.id}
              className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${
                isActive ? 'border-primary bg-card shadow-sm ring-1 ring-primary' : 'border-border bg-card'
              }`}
            >
              <button onClick={() => setActive(q.id)} className="flex items-center gap-1.5" title={q.question}>
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${color.dot}`} />
                <span className="font-medium">{q.title}</span>
                <span className="text-muted-foreground">
                  {!d ? (
                    <span className="text-warning">not set</span>
                  ) : d.start === null ? (
                    'no answer'
                  ) : span ? (
                    `L${span[0]}–${span[1]}${d.end != null ? '' : '…'}`
                  ) : (
                    ''
                  )}
                </span>
              </button>
              {isActive && (
                <span className="flex gap-1 border-l border-border pl-2">
                  {d?.start != null && (
                    <button
                      onClick={() => {
                        const line = d.start as number
                        setPdfPage(pageOfLine(line))
                        window.document.getElementById(`seg-line-${line}`)?.scrollIntoView({ block: 'center' })
                      }}
                      className="text-muted-foreground hover:underline"
                    >
                      show
                    </button>
                  )}
                  {d?.end != null && (
                    <button
                      onClick={() => update(q.id, { start: d.start, end: null })}
                      className="text-muted-foreground hover:underline"
                    >
                      clear end
                    </button>
                  )}
                  <button
                    onClick={() => update(q.id, { start: null, end: null })}
                    className="text-muted-foreground hover:underline"
                    title="The student did not answer this question (graded as blank)"
                  >
                    no answer
                  </button>
                  {d && (
                    <button onClick={() => update(q.id, undefined)} className="text-muted-foreground hover:underline">
                      unset
                    </button>
                  )}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Side by side */}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        <iframe
          // Remounted on page change: the browser's PDF viewer only honours
          // `#page=` on load.
          key={pdfPage}
          title="Submitted PDF"
          src={`${API_URL}/submissions/${submission.id}/file?inline=true#page=${pdfPage}`}
          className="h-full w-full rounded-lg border bg-white"
        />
        <div className="h-full overflow-y-auto rounded-lg border border-border bg-card py-2 font-mono text-xs">
          {lines.map((text, i) => {
            const line = i + 1
            const owner = lineOwner.get(line)
            const color = owner ? colorOf.get(owner) : undefined
            const pageIndex = pageStarts.indexOf(line)
            const isStart = owner !== undefined && spans.get(owner)?.[0] === line
            const imageMatch = IMAGE_LINE_RE.exec(text)
            const imageIndex = imageMatch ? imageIndexByName.get(imageMatch[1]) : undefined
            const dead = !owner && line >= Math.min(firstStart, lines.length + 1)
            return (
              <div key={line}>
                {pageIndex >= 0 && (
                  <button
                    onClick={() => setPdfPage(pageIndex + 1)}
                    className="my-1 block w-full border-t border-dashed border-input text-center text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    page {pageIndex + 1}
                  </button>
                )}
                <div
                  id={`seg-line-${line}`}
                  onClick={(e) => handleLineClick(line, e.shiftKey)}
                  className={`flex cursor-pointer select-none border-l-4 hover:bg-accent ${
                    color ? `${color.bg} ${color.border}` : 'border-transparent'
                  } ${!owner ? 'text-muted-foreground' : 'text-foreground'} ${dead ? 'line-through decoration-muted-foreground/40' : ''}`}
                >
                  <span className="w-12 shrink-0 pr-2 text-right text-muted-foreground">{line}</span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words pr-2">
                    {isStart && owner && (
                      <span
                        className={`mr-2 rounded px-1 font-sans text-[10px] font-semibold text-white ${color?.dot}`}
                      >
                        {questions.find((q) => q.id === owner)?.title}
                      </span>
                    )}
                    {imageIndex !== undefined ? (
                      <img
                        src={`${API_URL}/submissions/${submission.id}/document/images/${imageIndex}`}
                        alt={imageMatch?.[1]}
                        className="my-1 max-h-48 rounded border border-border"
                      />
                    ) : (
                      text || ' '
                    )}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
