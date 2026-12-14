import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client } from '../client'
import { unwrap } from './core'
import { qk } from './keys'
import type { DecisionModel, LlmModel, LlmProvider, ReasoningEffort } from '../types'

// Grading-triggering hooks above send the active model (lib/activeModel.ts)
// as `?model_id=` themselves -- callers never pass it.

export function useLlmProviders() {
  return useQuery({
    queryKey: ['llm', 'providers'],
    queryFn: () => unwrap(client.GET('/llm/providers')) as Promise<LlmProvider[]>,
  })
}

export function useDecisionProviders() {
  return useQuery({
    queryKey: ['llm', 'decision-providers'],
    queryFn: () => unwrap(client.GET('/llm/decision-providers')) as Promise<LlmProvider[]>,
  })
}

export function useDecisionModels() {
  return useQuery({
    queryKey: qk.decisionModels,
    queryFn: () => unwrap(client.GET('/llm/decision-models')) as Promise<DecisionModel[]>,
  })
}

export function useCreateDecisionModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { provider: string; model: string; is_default: boolean }) =>
      unwrap(client.POST('/llm/decision-models', { body })) as Promise<DecisionModel>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.decisionModels }),
  })
}

export function useSetDefaultDecisionModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      unwrap(
        client.PUT('/llm/decision-models/{decision_model_id}/default', {
          params: { path: { decision_model_id: id } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.decisionModels }),
  })
}

export function useDeleteDecisionModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      unwrap(
        client.DELETE('/llm/decision-models/{decision_model_id}', { params: { path: { decision_model_id: id } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.decisionModels }),
  })
}

export function useLlmModels() {
  return useQuery({
    queryKey: ['llm', 'models'],
    queryFn: () => unwrap(client.GET('/llm/models')) as Promise<LlmModel[]>,
  })
}

export function useCreateLlmModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      provider: string
      model: string
      reasoning_effort: ReasoningEffort | null
      is_default: boolean
      is_favorite: boolean
    }) => unwrap(client.POST('/llm/models', { body })) as Promise<LlmModel>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.llmModels }),
  })
}

export function useUpdateLlmModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ modelId, reasoningEffort }: { modelId: number; reasoningEffort: ReasoningEffort | null }) =>
      unwrap(
        client.PATCH('/llm/models/{model_id}', {
          params: { path: { model_id: modelId } },
          body: { reasoning_effort: reasoningEffort },
        }),
      ) as Promise<LlmModel>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.llmModels }),
  })
}

export function useSetDefaultLlmModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (modelId: number) =>
      unwrap(client.PUT('/llm/models/{model_id}/default', { params: { path: { model_id: modelId } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.llmModels }),
  })
}

export function useSetFavoriteLlmModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ modelId, favorite }: { modelId: number; favorite: boolean }) => {
      const params = { params: { path: { model_id: modelId } } }
      return unwrap(
        favorite
          ? client.PUT('/llm/models/{model_id}/favorite', params)
          : client.DELETE('/llm/models/{model_id}/favorite', params),
      )
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.llmModels }),
  })
}

export function useDeleteLlmModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (modelId: number) =>
      unwrap(client.DELETE('/llm/models/{model_id}', { params: { path: { model_id: modelId } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.llmModels }),
  })
}
