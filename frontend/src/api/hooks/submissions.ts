import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveDecisionModelId, useActiveModelId } from '../../lib/activeModel'
import { client } from '../client'
import { IN_PROGRESS_STATUSES } from '../types'
import { unwrap } from './core'
import { qk } from './keys'
import type { Grade, Submission, SubmissionStatus } from '../types'

export function useSubmissions(filters?: {
  student_id?: number
  rubric_id?: number
  course_id?: number
  edition_id?: number
  batch_id?: number
  status?: SubmissionStatus
}) {
  return useQuery({
    queryKey: ['submissions', 'list', filters],
    queryFn: () =>
      unwrap(
        client.GET('/submissions', {
          params: { query: filters ?? {} },
        }),
      ) as unknown as Promise<Submission[]>,
    // Keep polling while anything listed is being worked on, so e.g. a
    // single-question regrade from the grading overview shows up when done.
    refetchInterval: (query) => (query.state.data?.some((s) => IN_PROGRESS_STATUSES.includes(s.status)) ? 3000 : false),
  })
}

export function useSubmission(id: number | undefined) {
  return useQuery({
    queryKey: ['submissions', id],
    queryFn: () =>
      unwrap(
        client.GET('/submissions/{submission_id}', {
          params: { path: { submission_id: id! } },
        }),
      ) as unknown as Promise<Submission>,
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && IN_PROGRESS_STATUSES.includes(status) ? 2000 : false
    },
  })
}

export function useRegradeSubmission() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: (submissionId: number) =>
      unwrap(
        client.POST('/submissions/{submission_id}/regrade', {
          params: {
            path: { submission_id: submissionId },
            query: { model_id: modelId, decision_model_id: decisionModelId },
          },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

/** `force` deletes even while the submission is still being processed
 * (the API answers `409` otherwise) -- for jobs that were lost. */
export function useDeleteSubmission() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, force = false }: { submissionId: number; force?: boolean }) =>
      unwrap(
        client.DELETE('/submissions/{submission_id}', {
          params: { path: { submission_id: submissionId }, query: { force } },
        }),
      ),
    onSuccess: (_data, { submissionId }) => {
      queryClient.removeQueries({ queryKey: ['submissions', submissionId] })
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSetSubmissionStudent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, studentId }: { submissionId: number; studentId: number }) =>
      unwrap(
        client.PUT('/submissions/{submission_id}/student', {
          params: { path: { submission_id: submissionId } },
          body: { student_id: studentId },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSetSubmissionLabel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, label }: { submissionId: number; label: string }) =>
      unwrap(
        client.PUT('/submissions/{submission_id}/label', {
          params: { path: { submission_id: submissionId } },
          body: { label },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSetManualGrade() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, questionId, grade }: { submissionId: number; questionId: string; grade: Grade }) =>
      unwrap(
        client.PUT('/submissions/{submission_id}/answers/{question_id}/grade', {
          params: { path: { submission_id: submissionId, question_id: questionId } },
          body: grade,
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

/** Re-run only the decision step of one answer (no LLM call): the decision
 * model picks its level again from the LLM's existing feedback. */
export function useReevaluateDecision() {
  const queryClient = useQueryClient()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: ({ submissionId, questionId }: { submissionId: number; questionId: string }) =>
      unwrap(
        client.POST('/submissions/{submission_id}/answers/{question_id}/decision', {
          params: {
            path: { submission_id: submissionId, question_id: questionId },
            query: { decision_model_id: decisionModelId },
          },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useClearManualGrade() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, questionId }: { submissionId: number; questionId: string }) =>
      unwrap(
        client.DELETE('/submissions/{submission_id}/answers/{question_id}/grade', {
          params: { path: { submission_id: submissionId, question_id: questionId } },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSetManualGeneralFeedback() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ submissionId, feedback }: { submissionId: number; feedback: string }) =>
      unwrap(
        client.PUT('/submissions/{submission_id}/general-feedback', {
          params: { path: { submission_id: submissionId } },
          body: { feedback },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useClearManualGeneralFeedback() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (submissionId: number) =>
      unwrap(
        client.DELETE('/submissions/{submission_id}/general-feedback', {
          params: { path: { submission_id: submissionId } },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

/** Rewrite only the LLM's general overview from the current (effective)
 * grades -- nothing else is re-graded. */
export function useRegenerateGeneralFeedback() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  return useMutation({
    mutationFn: (submissionId: number) =>
      unwrap(
        client.POST('/submissions/{submission_id}/general-feedback/regenerate', {
          params: { path: { submission_id: submissionId }, query: { model_id: modelId } },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useCreateSubmission() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: async ({
      file,
      studentId,
      label,
      rubricId,
      editionId,
      llmSegmentation = true,
    }: {
      file: File
      /** Exactly one of `studentId` / `label` (labelled submission). */
      studentId?: number
      label?: string
      rubricId: number
      editionId?: number
      /** Generic-document rubrics only: ask the LLM for a segmentation suggestion. */
      llmSegmentation?: boolean
    }) => {
      const formData = new FormData()
      formData.append('file', file)
      if (studentId) formData.append('student_id', String(studentId))
      if (label) formData.append('label', label)
      formData.append('rubric_id', String(rubricId))
      if (editionId) formData.append('edition_id', String(editionId))
      formData.append('llm_segmentation', String(llmSegmentation))
      // openapi-fetch types `body` from the JSON-ish multipart schema; the
      // actual wire format is a FormData instance (see defaultBodySerializer
      // in openapi-fetch, which passes FormData through untouched).
      return unwrap(
        client.POST('/submissions', {
          params: { query: { model_id: modelId, decision_model_id: decisionModelId } },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          body: formData as any,
        }),
      ) as unknown as Promise<Submission>
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.submissions }),
  })
}
