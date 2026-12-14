import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveDecisionModelId, useActiveModelId } from '../../lib/activeModel'
import { client } from '../client'
import { byMostRecentFirst, unwrap } from './core'
import { qk } from './keys'
import type { Batch, RegenerateGeneralFeedbackResult, RegradeResult, BatchType, BatchUploadResult } from '../types'

export function useBatches(filters?: { rubric_id?: number; edition_id?: number }) {
  return useQuery({
    queryKey: ['batches', 'list', filters],
    queryFn: async () =>
      byMostRecentFirst(
        await (unwrap(client.GET('/batches', { params: { query: filters ?? {} } })) as unknown as Promise<Batch[]>),
      ),
  })
}

export function useBatch(id: number | undefined) {
  return useQuery({
    queryKey: ['batches', id],
    queryFn: () =>
      unwrap(client.GET('/batches/{batch_id}', { params: { path: { batch_id: id! } } })) as unknown as Promise<Batch>,
    enabled: Boolean(id),
  })
}

/** Deletes the batch and every submission it created. Same `force`
 * semantics as `useDeleteSubmission`. */
export function useDeleteBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ batchId, force = false }: { batchId: number; force?: boolean }) =>
      unwrap(client.DELETE('/batches/{batch_id}', { params: { path: { batch_id: batchId }, query: { force } } })),
    onSuccess: (_data, { batchId }) => {
      queryClient.removeQueries({ queryKey: ['batches', batchId] })
      queryClient.invalidateQueries({ queryKey: qk.batches })
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useCreateBatch() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: async ({
      file,
      rubricId,
      editionId,
      type,
      llmSegmentation = true,
      matchStudents = true,
    }: {
      file: File
      rubricId: number
      editionId?: number
      type: BatchType
      llmSegmentation?: boolean
      /** `false`: no roster matching -- each submission is labelled by its folder name (group projects). */
      matchStudents?: boolean
    }) => {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('rubric_id', String(rubricId))
      if (editionId) formData.append('edition_id', String(editionId))
      formData.append('type', type)
      formData.append('llm_segmentation', String(llmSegmentation))
      formData.append('match_students', String(matchStudents))
      // See useCreateSubmission for why `body` is cast here: openapi-fetch
      // types multipart bodies from the JSON-ish schema, but the actual
      // wire format is a FormData instance, which it passes through
      // untouched.
      return unwrap(
        client.POST('/batches', {
          params: { query: { model_id: modelId, decision_model_id: decisionModelId } },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          body: formData as any,
        }),
      ) as unknown as Promise<BatchUploadResult>
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.batches })
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

/** Re-grade every submission of a batch (`POST /batches/{id}/regrade`). */
export function useRegradeBatch() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: (batchId: number) =>
      unwrap(
        client.POST('/batches/{batch_id}/regrade', {
          params: { path: { batch_id: batchId }, query: { model_id: modelId, decision_model_id: decisionModelId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.submissions }),
  })
}

export function useRegradeSubmissions() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: ({ submissionIds, questionId }: { submissionIds: number[]; questionId?: string }) =>
      unwrap(
        client.POST('/submissions/regrade', {
          params: { query: { model_id: modelId, decision_model_id: decisionModelId } },
          body: { submission_ids: submissionIds, question_id: questionId ?? null },
        }),
      ) as unknown as Promise<RegradeResult>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.submissions }),
  })
}

/** Bulk version of useRegenerateGeneralFeedback; ungraded submissions are
 * skipped server-side (counted in `skipped`). */
export function useRegenerateGeneralFeedbacks() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  return useMutation({
    mutationFn: (submissionIds: number[]) =>
      unwrap(
        client.POST('/submissions/general-feedback/regenerate', {
          params: { query: { model_id: modelId } },
          body: { submission_ids: submissionIds },
        }),
      ) as unknown as Promise<RegenerateGeneralFeedbackResult>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.submissions }),
  })
}
