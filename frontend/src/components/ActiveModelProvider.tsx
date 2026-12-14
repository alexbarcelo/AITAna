import { useMemo, useState, type ReactNode } from 'react'
import { useDecisionModels, useLlmModels } from '../api/hooks'
import { ActiveModelContext, resolveActiveModel } from '../lib/activeModel'

const STORAGE_KEY = 'aitana.activeModelId'
const DECISION_STORAGE_KEY = 'aitana.activeDecisionModelId'

// Storage can be unavailable (private window, blocked site data) -- the
// active model then just doesn't survive a reload, falling back to the default.
function readStoredId(key = STORAGE_KEY): number | null {
  try {
    const stored = Number(localStorage.getItem(key))
    return Number.isInteger(stored) && stored > 0 ? stored : null
  } catch {
    return null
  }
}

function writeStoredId(id: number | null, key = STORAGE_KEY) {
  try {
    if (id) localStorage.setItem(key, String(id))
    else localStorage.removeItem(key)
  } catch {
    // see readStoredId
  }
}

export default function ActiveModelProvider({ children }: { children: ReactNode }) {
  const { data: models } = useLlmModels()
  const { data: decisionModels } = useDecisionModels()
  const [storedId, setStoredId] = useState(() => readStoredId())
  const [storedDecisionId, setStoredDecisionId] = useState(() => readStoredId(DECISION_STORAGE_KEY))

  const value = useMemo(
    () => ({
      models,
      activeModel: resolveActiveModel(models, storedId),
      setActiveModelId: (id: number | null) => {
        writeStoredId(id)
        setStoredId(id)
      },
      decisionModels,
      activeDecisionModel: resolveActiveModel(decisionModels, storedDecisionId),
      setActiveDecisionModelId: (id: number | null) => {
        writeStoredId(id, DECISION_STORAGE_KEY)
        setStoredDecisionId(id)
      },
    }),
    [models, storedId, decisionModels, storedDecisionId],
  )

  return <ActiveModelContext.Provider value={value}>{children}</ActiveModelContext.Provider>
}
