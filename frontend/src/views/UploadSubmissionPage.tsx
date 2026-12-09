'use client'

import { Upload } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage, useCreateSubmission, useEditions, useRubrics, useStudents } from '../api/hooks'
import { FORMAT_FILE_INFO, SEGMENTED_FORMATS } from '../api/types'
import Field from '../components/Field'
import LlmSegmentationCheckbox from '../components/LlmSegmentationCheckbox'
import PageHeader from '../components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { parseId } from '../lib/ids'

export default function UploadSubmissionPage() {
  const searchParams = useSearchParams()
  const { data: students } = useStudents()
  const { data: rubrics } = useRubrics()
  const { data: editions } = useEditions()
  const createSubmission = useCreateSubmission()
  const router = useRouter()

  // Labelled = no roster student, just a free-form label (group projects).
  const [labelled, setLabelled] = useState(false)
  const [studentId, setStudentId] = useState('')
  const [label, setLabel] = useState('')
  // `?rubric_id=` (from a rubric page) preselects the rubric.
  const [rubricId, setRubricId] = useState(searchParams.get('rubric_id') ?? '')
  const [editionId, setEditionId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [llmSegmentation, setLlmSegmentation] = useState(true)

  const selectedRubric = rubrics?.find((r) => String(r.id) === rubricId)
  // A rubric with a fixed edition (e.g. an exam) determines the edition; one
  // without (a lab reused across editions) needs it picked. Editions are
  // global -- any edition is a valid pick.
  const fixedEdition = selectedRubric?.edition ?? null

  // The rubric dictates the expected file format (see Rubric.format).
  const fileInfo = FORMAT_FILE_INFO[selectedRubric?.format ?? 'pdf_form']
  const segmented = Boolean(selectedRubric && SEGMENTED_FORMATS.includes(selectedRubric.format))

  const needsExplicitEdition = Boolean(selectedRubric) && !fixedEdition
  const hasOwner = labelled ? label.trim() !== '' : studentId !== ''
  const canSubmit = Boolean(file && hasOwner && rubricId && (fixedEdition || editionId))

  function handleRubricChange(nextRubricId: string) {
    setRubricId(nextRubricId)
    setEditionId('') // a different rubric may have a different (or no) fixed edition
    setFile(null) // a different rubric may expect a different file format
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit || !file) return
    createSubmission.mutate(
      {
        file,
        ...(labelled ? { label: label.trim() } : { studentId: Number(studentId) }),
        rubricId: Number(rubricId),
        editionId: needsExplicitEdition ? parseId(editionId) : undefined,
        llmSegmentation,
      },
      {
        onSuccess: (submission) => router.push(`/submissions/${submission.id}`),
        onError: (err) => toast.error(errorMessage(err, 'Upload failed.')),
      },
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload a submission"
        description={
          <>
            One student&apos;s file, graded in the background -- you&apos;ll land on its live status page. For a whole
            assignment at once, upload a{' '}
            <Link href="/batches" className="link">
              batch
            </Link>
            .
          </>
        }
      />

      <form onSubmit={handleSubmit} className="max-w-2xl">
        <Card>
          <CardContent className="space-y-5">
            <Field label="Rubric">
              <Select value={rubricId} onValueChange={handleRubricChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a rubric" />
                </SelectTrigger>
                <SelectContent>
                  {rubrics?.map((rubric) => (
                    <SelectItem key={rubric.id} value={String(rubric.id)}>
                      {rubric.title}
                      <span className="text-muted-foreground"> · {rubric.course.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field
              label="Edition"
              hint={
                selectedRubric && !fixedEdition ? 'This rubric is reusable across editions: pick the term.' : undefined
              }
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

            <div className="space-y-3">
              <Label>Who handed it in</Label>
              <RadioGroup
                value={labelled ? 'label' : 'student'}
                onValueChange={(v) => setLabelled(v === 'label')}
                className="flex gap-6"
              >
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="student" id="owner-student" />
                  <Label htmlFor="owner-student" className="font-normal">
                    A roster student
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="label" id="owner-label" />
                  <Label htmlFor="owner-label" className="font-normal">
                    A label (e.g. a group)
                  </Label>
                </div>
              </RadioGroup>
              {labelled ? (
                <Input
                  required
                  aria-label="Label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Group 3"
                />
              ) : (
                <Select value={studentId} onValueChange={setStudentId}>
                  <SelectTrigger className="w-full" aria-label="Student">
                    <SelectValue placeholder="Select a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {students?.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {s.name} <span className="font-mono text-muted-foreground">({s.student_id})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <Field label={`Answer sheet (${fileInfo.uploadLabel})`} htmlFor="submission-file">
              <Input
                // Remounted when the rubric changes, so a picked file of the wrong format is cleared.
                key={rubricId}
                id="submission-file"
                required
                type="file"
                accept={fileInfo.accept}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>

            {segmented && <LlmSegmentationCheckbox checked={llmSegmentation} onChange={setLlmSegmentation} />}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={!canSubmit || createSubmission.isPending}>
              <Upload />
              {createSubmission.isPending ? 'Uploading...' : segmented ? 'Upload and convert' : 'Upload and grade'}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  )
}
