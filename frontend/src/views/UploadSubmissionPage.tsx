'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { Upload } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { errorMessage, useCreateSubmission, useEditions, useRubrics, useStudents } from '../api/hooks'
import { FORMAT_FILE_INFO, SEGMENTED_FORMATS } from '../api/types'
import Field from '../components/Field'
import Combobox from '../components/form/Combobox'
import FileDropzone from '../components/form/FileDropzone'
import FormField from '../components/form/FormField'
import LlmSegmentationCheckbox from '../components/LlmSegmentationCheckbox'
import { FormPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { parseId } from '../lib/ids'

/** Form values are strings (ids come from pickers); converted on submit. */
function makeSchema(needsEdition: boolean) {
  return z
    .object({
      rubricId: z.string().min(1, 'Pick a rubric.'),
      editionId: z.string(),
      // Labelled = no roster student, just a free-form label (group projects).
      owner: z.enum(['student', 'label']),
      studentId: z.string(),
      label: z.string(),
      file: z.instanceof(File, { message: 'Choose the answer sheet.' }).nullable(),
      llmSegmentation: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (needsEdition && !v.editionId)
        ctx.addIssue({ code: 'custom', path: ['editionId'], message: 'Pick an edition.' })
      if (v.owner === 'student' && !v.studentId)
        ctx.addIssue({ code: 'custom', path: ['studentId'], message: 'Pick a student.' })
      if (v.owner === 'label' && !v.label.trim())
        ctx.addIssue({ code: 'custom', path: ['label'], message: 'Enter a label.' })
      if (!v.file) ctx.addIssue({ code: 'custom', path: ['file'], message: 'Choose the answer sheet.' })
    })
}
type Values = z.infer<ReturnType<typeof makeSchema>>

export default function UploadSubmissionPage() {
  const searchParams = useSearchParams()
  const { data: students } = useStudents()
  const { data: rubrics } = useRubrics()
  const { data: editions } = useEditions()
  const createSubmission = useCreateSubmission()
  const router = useRouter()

  const [needsEdition, setNeedsEdition] = useState(false)
  const schema = useMemo(() => makeSchema(needsEdition), [needsEdition])

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      // `?rubric_id=` (from a rubric page) preselects the rubric.
      rubricId: searchParams.get('rubric_id') ?? '',
      editionId: '',
      owner: 'student',
      studentId: '',
      label: '',
      file: null,
      llmSegmentation: true,
    },
  })
  const { control, setValue, resetField } = form
  const [rubricId, owner, llmSegmentation] = useWatch({ control, name: ['rubricId', 'owner', 'llmSegmentation'] })

  const selectedRubric = rubrics?.find((r) => String(r.id) === rubricId)
  // A rubric with a fixed edition (e.g. an exam) determines the edition; one
  // without (a lab reused across editions) needs it picked. Editions are
  // global -- any edition is a valid pick.
  const fixedEdition = selectedRubric?.edition ?? null
  const needsExplicitEdition = Boolean(selectedRubric) && !fixedEdition
  if (needsExplicitEdition !== needsEdition) setNeedsEdition(needsExplicitEdition)

  // The rubric dictates the expected file format (see Rubric.format).
  const fileInfo = FORMAT_FILE_INFO[selectedRubric?.format ?? 'pdf_form']
  const segmented = Boolean(selectedRubric && SEGMENTED_FORMATS.includes(selectedRubric.format))

  function onSubmit(v: Values) {
    if (!v.file) return
    createSubmission.mutate(
      {
        file: v.file,
        ...(v.owner === 'label' ? { label: v.label.trim() } : { studentId: Number(v.studentId) }),
        rubricId: Number(v.rubricId),
        editionId: needsExplicitEdition ? parseId(v.editionId) : undefined,
        llmSegmentation: v.llmSegmentation,
      },
      {
        onSuccess: (submission) => router.push(`/submissions/${submission.id}`),
        onError: (err) => toast.error(errorMessage(err, 'Upload failed.')),
      },
    )
  }

  return (
    <FormPage>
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

      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl" noValidate>
        <Card>
          <CardContent className="space-y-5">
            <FormField control={control} name="rubricId" label="Rubric">
              {({ field, id }) => (
                <Combobox
                  id={id}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v)
                    // A different rubric may have another edition and file format.
                    setValue('editionId', '')
                    resetField('file', { defaultValue: null })
                  }}
                  placeholder="Select a rubric"
                  searchPlaceholder="Search rubrics..."
                  options={rubrics?.map((r) => ({ value: String(r.id), label: r.title, hint: r.course.name }))}
                />
              )}
            </FormField>

            {fixedEdition ? (
              <Field label="Edition" hint="Fixed by the rubric.">
                <Input disabled value={fixedEdition.name} />
              </Field>
            ) : (
              <FormField
                control={control}
                name="editionId"
                label="Edition"
                hint={selectedRubric ? 'This rubric is reusable across editions: pick the term.' : undefined}
              >
                {({ field, id }) => (
                  <Combobox
                    id={id}
                    value={field.value}
                    onChange={field.onChange}
                    disabled={!selectedRubric}
                    placeholder={selectedRubric ? 'Select an edition' : 'Pick a rubric first'}
                    options={editions?.map((e) => ({ value: String(e.id), label: e.name }))}
                  />
                )}
              </FormField>
            )}

            <div className="space-y-3">
              <Label>Who handed it in</Label>
              <RadioGroup
                value={owner}
                onValueChange={(v) => setValue('owner', v as Values['owner'])}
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
              {owner === 'label' ? (
                <FormField control={control} name="label" label={<span className="sr-only">Label</span>}>
                  {({ field, id }) => <Input id={id} {...field} placeholder="e.g. Group 3" />}
                </FormField>
              ) : (
                <FormField control={control} name="studentId" label={<span className="sr-only">Student</span>}>
                  {({ field, id }) => (
                    <Combobox
                      id={id}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select a student"
                      searchPlaceholder="Search by name or student ID..."
                      options={students?.map((s) => ({ value: String(s.id), label: s.name, hint: s.student_id }))}
                    />
                  )}
                </FormField>
              )}
            </div>

            <FormField control={control} name="file" label={`Answer sheet (${fileInfo.uploadLabel})`}>
              {({ field, id }) => (
                <FileDropzone
                  // Remounted when the rubric changes, so a wrong-format rejection message clears.
                  key={rubricId}
                  id={id}
                  file={field.value}
                  onChange={field.onChange}
                  extensions={fileInfo.extensions}
                />
              )}
            </FormField>

            {segmented && (
              <LlmSegmentationCheckbox checked={llmSegmentation} onChange={(v) => setValue('llmSegmentation', v)} />
            )}
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={createSubmission.isPending}>
              <Upload />
              {createSubmission.isPending ? 'Uploading...' : segmented ? 'Upload and convert' : 'Upload and grade'}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </FormPage>
  )
}
