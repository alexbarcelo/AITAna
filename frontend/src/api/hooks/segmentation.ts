import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveDecisionModelId, useActiveModelId } from '../../lib/activeModel'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { AnswerSegment, Submission, SubmissionDocument } from '../types'

export function useSubmissionDocument(id: number | undefined, enabled = true) {
  return useQuery({
    queryKey: ['submissions', id, 'document'],
    queryFn: () =>
      unwrap(
        client.GET('/submissions/{submission_id}/document', { params: { path: { submission_id: id! } } }),
      ) as Promise<SubmissionDocument>,
    enabled: Boolean(id) && enabled,
    // The converted document never changes once it exists.
    staleTime: Infinity,
  })
}

export function useSaveSegments() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  const decisionModelId = useActiveDecisionModelId()
  return useMutation({
    mutationFn: ({
      submissionId,
      segments,
      grade,
    }: {
      submissionId: number
      segments: AnswerSegment[]
      grade: boolean
    }) =>
      unwrap(
        client.PUT('/submissions/{submission_id}/segments', {
          params: {
            path: { submission_id: submissionId },
            query: { model_id: modelId, decision_model_id: decisionModelId },
          },
          body: { segments, grade },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSuggestSegments() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  return useMutation({
    mutationFn: (submissionId: number) =>
      unwrap(
        client.POST('/submissions/{submission_id}/segments/suggest', {
          params: { path: { submission_id: submissionId }, query: { model_id: modelId } },
        }),
      ) as unknown as Promise<Submission>,
    onSuccess: (submission) => {
      queryClient.setQueryData(['submissions', submission.id], submission)
      queryClient.invalidateQueries({ queryKey: qk.submissions })
    },
  })
}

export function useSuggestBatchSegments() {
  const queryClient = useQueryClient()
  const modelId = useActiveModelId()
  return useMutation({
    mutationFn: (batchId: number) =>
      unwrap(
        client.POST('/batches/{batch_id}/segments/suggest', {
          params: { path: { batch_id: batchId }, query: { model_id: modelId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.submissions }),
  })
}
