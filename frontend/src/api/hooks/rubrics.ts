import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveDecisionModelId, useActiveModelId } from '../../lib/activeModel'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { GradingScale, Question, Rubric, SubmissionFormat, TestAnswerResult } from '../types'

export function useRubrics(filters?: { course_id?: number; edition_id?: number }) {
  return useQuery({
    queryKey: ['rubrics', 'list', filters],
    queryFn: () => unwrap(client.GET('/rubrics', { params: { query: filters ?? {} } })) as Promise<Rubric[]>,
  })
}

/** `{rubric_id: submission count}`; rubrics with none are absent. Keyed
 * under `submissions` so anything invalidating submissions refreshes it. */
export function useRubricSubmissionCounts() {
  return useQuery({
    queryKey: ['submissions', 'counts-by-rubric'],
    queryFn: () => unwrap(client.GET('/rubrics/submission-counts')) as Promise<Record<string, number>>,
  })
}

export function useRubric(id: number | undefined) {
  return useQuery({
    queryKey: ['rubrics', id],
    queryFn: () =>
      unwrap(client.GET('/rubrics/{rubric_id}', { params: { path: { rubric_id: id! } } })) as Promise<Rubric>,
    enabled: Boolean(id),
  })
}

export function useCreateRubric() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      title: string
      slug?: string
      course_id: number
      edition_id?: number
      // Required here (unlike the YAML-upload path below) because the
      // generated `RubricIn` type -- despite the field being genuinely
      // optional server-side, defaulting to `pdf_form` -- comes out non-optional:
      // openapi-typescript treats a schema property carrying a `default` as
      // always-present, since that's true for *responses* but this same
      // generated type doubles as the request body shape here. The caller
      // (NewRubricForm's ManualRubricForm) always has a concrete value from
      // its own `format` state, so this isn't a real constraint in practice.
      format: SubmissionFormat
      grading_scale?: GradingScale
      context?: string | null
      general_feedback_instructions?: string | null
      question_feedback: boolean
      general_feedback: boolean
      questions: Question[]
    }) => unwrap(client.POST('/rubrics', { body })) as Promise<Rubric>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.rubrics }),
  })
}

export function useUpdateRubric() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      rubricId,
      ...body
    }: {
      rubricId: number
      title: string
      slug?: string
      course_id: number
      edition_id?: number
      // See useCreateRubric for why this is required here rather than
      // optional despite defaulting server-side.
      format: SubmissionFormat
      grading_scale?: GradingScale
      context?: string | null
      general_feedback_instructions?: string | null
      question_feedback: boolean
      general_feedback: boolean
      questions: Question[]
    }) =>
      unwrap(
        client.PUT('/rubrics/{rubric_id}', { params: { path: { rubric_id: rubricId } }, body }),
      ) as Promise<Rubric>,
    onSuccess: (rubric) => {
      queryClient.setQueryData(['rubrics', rubric.id], rubric)
      queryClient.invalidateQueries({ queryKey: qk.rubrics })
    },
  })
}

export function useUploadRubricYaml() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      file,
      slug,
      courseId,
      editionId,
      format,
    }: {
      file: File
      slug?: string
      courseId?: number
      editionId?: number
      format?: SubmissionFormat
    }) => {
      const formData = new FormData()
      formData.append('yaml_file', file)
      if (slug) formData.append('slug', slug)
      if (courseId) formData.append('course_id', String(courseId))
      if (editionId) formData.append('edition_id', String(editionId))
      if (format) formData.append('format', format)
      // See useCreateSubmission for why `body` is cast here: openapi-fetch
      // types multipart bodies from the JSON-ish schema, but the actual wire
      // format is a FormData instance, which it passes through untouched.
      return unwrap(
        client.POST('/rubrics/upload', {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          body: formData as any,
        }),
      ) as Promise<Rubric>
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.rubrics }),
  })
}

export function useUpdateRubricYaml() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      rubricId,
      file,
      slug,
      courseId,
      editionId,
      format,
    }: {
      rubricId: number
      file: File
      slug?: string
      courseId?: number
      editionId?: number
      format?: SubmissionFormat
    }) => {
      const formData = new FormData()
      formData.append('yaml_file', file)
      if (slug) formData.append('slug', slug)
      if (courseId) formData.append('course_id', String(courseId))
      if (editionId) formData.append('edition_id', String(editionId))
      if (format) formData.append('format', format)
      // See useCreateSubmission for why `body` is cast here: openapi-fetch
      // types multipart bodies from the JSON-ish schema, but the actual wire
      // format is a FormData instance, which it passes through untouched.
      return unwrap(
        client.PUT('/rubrics/{rubric_id}/upload', {
          params: { path: { rubric_id: rubricId } },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          body: formData as any,
        }),
      ) as Promise<Rubric>
    },
    onSuccess: (rubric) => {
      queryClient.setQueryData(['rubrics', rubric.id], rubric)
      queryClient.invalidateQueries({ queryKey: qk.rubrics })
    },
  })
}

export function useDeleteRubric() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (rubricId: number) =>
      unwrap(client.DELETE('/rubrics/{rubric_id}', { params: { path: { rubric_id: rubricId } } })),
    onSuccess: (_data, rubricId) => {
      queryClient.removeQueries({ queryKey: ['rubrics', rubricId] })
      queryClient.invalidateQueries({ queryKey: qk.rubrics })
    },
  })
}

export function useTestRubricAnswer() {
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: ({ rubricId, questionId, answer }: { rubricId: number; questionId: string; answer: string }) =>
      unwrap(
        client.POST('/rubrics/{rubric_id}/test-answer', {
          params: { path: { rubric_id: rubricId }, query: { model_id: modelId, decision_model_id: decisionModelId } },
          body: { question_id: questionId, answer },
        }),
      ) as Promise<TestAnswerResult>,
    // No cache to invalidate -- this doesn't persist anything (see the
    // endpoint's own docstring), it's a "try it" call.
  })
}
