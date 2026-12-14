import { createContext, useContext } from 'react'
import type { DecisionModel, LlmModel } from '../api/types'

/**
 * The "active model": which registered LLM model this browser grades with.
 * A per-viewer choice (kept in localStorage by `ActiveModelProvider`), unlike
 * the backend-stored default it falls back to -- picking a model here never
 * changes what anyone else grades with.
 */
export interface ActiveModelState {
  models?: LlmModel[]
  activeModel?: LlmModel
  setActiveModelId: (id: number | null) => void
  /** The same per-browser choice for the decision model (see `DecisionModel`). */
  decisionModels?: DecisionModel[]
  activeDecisionModel?: DecisionModel
  setActiveDecisionModelId: (id: number | null) => void
}

export const ActiveModelContext = createContext<ActiveModelState>({
  setActiveModelId: () => {},
  setActiveDecisionModelId: () => {},
})

export function useActiveModel(): ActiveModelState {
  return useContext(ActiveModelContext)
}

/** What every grading-triggering hook sends as `?model_id=`. `undefined`
 * (models not loaded yet, or none usable) lets the backend fall back to its
 * default, or reject the request if there is none. */
export function useActiveModelId(): number | undefined {
  return useActiveModel().activeModel?.id
}

/** What every grading-triggering hook sends as `?decision_model_id=`;
 * `undefined` = the backend's default decision model (if any). */
export function useActiveDecisionModelId(): number | undefined {
  return useActiveModel().activeDecisionModel?.id
}

/** The stored choice if it still exists and is usable, else the default. A
 * stale choice (model deleted, provider key removed) silently falls back
 * rather than making every grading request fail -- the header always shows
 * which model is actually active. */
export function resolveActiveModel<M extends { id: number; is_default: boolean; available: boolean }>(
  models: M[] | undefined,
  storedId: number | null,
): M | undefined {
  if (!models) return undefined
  const stored = models.find((m) => m.id === storedId && m.available)
  return stored ?? models.find((m) => m.is_default && m.available)
}

export function modelLabel(model: Pick<LlmModel, 'provider' | 'model' | 'reasoning_effort'>): string {
  const effort = model.reasoning_effort ? ` (${model.reasoning_effort})` : ''
  return `${model.provider} · ${model.model}${effort}`
}

export function decisionModelLabel(model: Pick<DecisionModel, 'provider' | 'model'>): string {
  return `${model.provider} · ${model.model}`
}
