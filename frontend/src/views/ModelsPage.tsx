'use client'

import { BadgeCheck, CheckCircle2, Gauge, Pencil, Plus, RotateCcw, Star, StarOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  errorMessage,
  useCreateLlmModel,
  useDecisionModel,
  useDecisionProviders,
  useResetDecisionModel,
  useSetDecisionModel,
  useDeleteLlmModel,
  useLlmProviders,
  useSetDefaultLlmModel,
  useSetFavoriteLlmModel,
  useUpdateLlmModel,
} from '../api/hooks'
import { REASONING_EFFORTS, type DecisionModelStatus, type LlmModel, type ReasoningEffort } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { type Column } from '../components/DataTable'
import Field, { NONE } from '../components/Field'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { modelLabel, useActiveModel } from '../lib/activeModel'

// Just a hint of what an identifier looks like for each provider.
const MODEL_PLACEHOLDERS: Record<string, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-5',
  ollama: 'llama3.2',
  openrouter: 'z-ai/glm-4.5',
}

/** `NONE` <-> `null`: "leave the provider's own default". */
function ReasoningEffortSelect({
  value,
  onChange,
}: {
  value: ReasoningEffort | null
  onChange: (value: ReasoningEffort | null) => void
}) {
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : (v as ReasoningEffort))}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Provider default</SelectItem>
        {REASONING_EFFORTS.map((effort) => (
          <SelectItem key={effort} value={effort} className="capitalize">
            {effort}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export default function ModelsPage() {
  const { models, activeModel, setActiveModelId } = useActiveModel()
  const setDefault = useSetDefaultLlmModel()
  const setFavorite = useSetFavoriteLlmModel()
  const deleteModel = useDeleteLlmModel()
  const confirm = useConfirm()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<LlmModel | null>(null)

  const onError = (fallback: string) => (err: unknown) => toast.error(errorMessage(err, fallback))

  async function handleDelete(model: LlmModel) {
    const ok = await confirm({
      title: `Delete ${modelLabel(model)}?`,
      description: 'It disappears from every model picker. Grades it already produced are kept.',
      destructive: true,
    })
    if (ok) deleteModel.mutate(model.id, { onError: onError('Delete failed.') })
  }

  const columns: Column<LlmModel>[] = [
    {
      id: 'model',
      header: 'Model',
      cell: (m) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {m.is_favorite && <Star className="size-3.5 fill-current text-primary" aria-label="Favorite" />}
            <span className="font-mono text-sm font-medium">{m.model}</span>
          </div>
          {!m.available && <div className="text-xs text-warning">Unavailable: {m.unavailable_reason}</div>}
        </div>
      ),
      sortValue: (m) => m.model,
    },
    { id: 'provider', header: 'Provider', cell: (m) => m.provider, sortValue: (m) => m.provider },
    {
      id: 'effort',
      header: 'Reasoning effort',
      cell: (m) => (
        <span className="capitalize">
          {m.reasoning_effort ?? <span className="text-muted-foreground">default</span>}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (m) => (
        <div className="flex flex-wrap gap-1">
          {m.id === activeModel?.id && <Badge variant="default">active here</Badge>}
          {m.is_default && <Badge variant="info">default</Badge>}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Models"
        description="Grading is two steps: a grading LLM reads each answer and writes the feedback, then the decision model picks the level from that feedback. API keys stay in the server's environment."
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg">Grading models</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              The model marked <strong>active here</strong> grades everything started from this browser
              {activeModel ? (
                <>
                  {' '}
                  (now <span className="font-mono">{modelLabel(activeModel)}</span>)
                </>
              ) : null}
              ; switch with <span className="whitespace-nowrap">⋯ → Use in this browser</span>. Other browsers use the{' '}
              <strong>default</strong>. Reasoning effort asks the model to think harder (slower, more tokens).
            </p>
          </div>
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Add model
          </Button>
        </div>

        <DataTable
          rows={models}
          columns={columns}
          rowKey={(m) => m.id}
          loading={!models}
          empty="No models yet -- add one to start grading."
          actions={(m) => (
            <RowActions
              label={modelLabel(m)}
              actions={[
                {
                  label: 'Use in this browser',
                  icon: CheckCircle2,
                  onSelect: () => setActiveModelId(m.id),
                  disabled: !m.available || m.id === activeModel?.id,
                },
                {
                  label: 'Make default',
                  icon: BadgeCheck,
                  onSelect: () => setDefault.mutate(m.id, { onError: onError('Failed to set the default.') }),
                  disabled: m.is_default,
                },
                {
                  label: m.is_favorite ? 'Remove from favorites' : 'Add to favorites',
                  icon: m.is_favorite ? StarOff : Star,
                  onSelect: () =>
                    setFavorite.mutate(
                      { modelId: m.id, favorite: !m.is_favorite },
                      { onError: onError('Failed to update favorites.') },
                    ),
                },
                { label: 'Edit reasoning effort', icon: Gauge, onSelect: () => setEditing(m), separator: true },
                { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => handleDelete(m) },
              ]}
            />
          )}
        />
      </section>

      <DecisionModelSection />

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          {adding && <AddModelForm onDone={() => setAdding(false)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          {editing && <EditEffortForm model={editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function EditEffortForm({ model, onDone }: { model: LlmModel; onDone: () => void }) {
  const updateModel = useUpdateLlmModel()
  const [effort, setEffort] = useState<ReasoningEffort | null>(model.reasoning_effort ?? null)
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        updateModel.mutate(
          { modelId: model.id, reasoningEffort: effort },
          { onSuccess: onDone, onError: (err) => toast.error(errorMessage(err, 'Update failed.')) },
        )
      }}
    >
      <DialogHeader>
        <DialogTitle>Reasoning effort</DialogTitle>
        <DialogDescription>{modelLabel(model)}</DialogDescription>
      </DialogHeader>
      <Field label="Effort" hint="Applies to gradings started from now on.">
        <ReasoningEffortSelect value={effort} onChange={setEffort} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={updateModel.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function AddModelForm({ onDone }: { onDone: () => void }) {
  const { data: providers } = useLlmProviders()
  const createModel = useCreateLlmModel()
  const available = providers?.filter((p) => p.available) ?? []
  const unavailable = providers?.filter((p) => !p.available) ?? []

  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort | null>(null)
  const [isDefault, setIsDefault] = useState(false)
  const [isFavorite, setIsFavorite] = useState(false)
  // Falls back to the first usable provider until one is picked explicitly.
  const selectedProvider = available.some((p) => p.name === provider) ? provider : (available[0]?.name ?? '')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    createModel.mutate(
      {
        provider: selectedProvider,
        model: model.trim(),
        reasoning_effort: reasoningEffort,
        is_default: isDefault,
        is_favorite: isFavorite,
      },
      {
        onSuccess: () => {
          toast.success('Model added.')
          onDone()
        },
        onError: (err) => toast.error(errorMessage(err, 'Failed to add the model.')),
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Add a model</DialogTitle>
        <DialogDescription>Register a model of a configured provider for grading.</DialogDescription>
      </DialogHeader>
      {providers && available.length === 0 ? (
        <Alert variant="destructive">
          <AlertTitle>No LLM provider is configured on the server</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {unavailable.map((p) => (
                <li key={p.name}>
                  <strong>{p.name}</strong>: {p.unavailable_reason}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Provider">
              <Select value={selectedProvider} onValueChange={setProvider}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {available.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Model identifier" htmlFor="model-identifier">
              <Input
                id="model-identifier"
                required
                autoFocus
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={MODEL_PLACEHOLDERS[selectedProvider] ?? ''}
                className="font-mono"
              />
            </Field>
          </div>
          <Field label="Reasoning effort">
            <ReasoningEffortSelect value={reasoningEffort} onChange={setReasoningEffort} />
          </Field>
          <div className="flex gap-6">
            <div className="flex items-center gap-2">
              <Checkbox id="model-default" checked={isDefault} onCheckedChange={(v) => setIsDefault(v === true)} />
              <Label htmlFor="model-default">Default</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="model-favorite" checked={isFavorite} onCheckedChange={(v) => setIsFavorite(v === true)} />
              <Label htmlFor="model-favorite">Favorite</Label>
            </div>
          </div>
          {unavailable.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Not configured: {unavailable.map((p) => `${p.name} (${p.unavailable_reason})`).join('; ')}
            </p>
          )}
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={createModel.isPending || !selectedProvider || !model.trim()}>
          Add model
        </Button>
      </DialogFooter>
    </form>
  )
}

const DECISION_MODEL_PLACEHOLDERS: Record<string, string> = {
  openrouter: 'microsoft/decision-1',
  google_genai: 'gemini-decision-1',
}

function DecisionModelSection() {
  const { data: status } = useDecisionModel()
  const reset = useResetDecisionModel()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)

  async function handleReset() {
    const fallback = status?.environment_provider
      ? `the server setting (${status.environment_provider} · ${status.environment_model ?? '?'})`
      : 'no decision model (the server has none configured)'
    const ok = await confirm({
      title: 'Use the server setting?',
      description: `Forget the decision model chosen here and go back to ${fallback}. Applies to gradings started from now on.`,
      confirmLabel: 'Use server setting',
    })
    if (ok)
      reset.mutate(undefined, {
        onSuccess: () => toast.success('Decision model reset to the server setting.'),
        onError: (err) => toast.error(errorMessage(err, 'Reset failed.')),
      })
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg">Decision model</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Picks every graded answer&apos;s level from the grading LLM&apos;s feedback (it never sees the LLM&apos;s own
          level). One for the whole deployment. Without a usable one, grades keep the LLM&apos;s level, marked as
          undecided.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          {!status ? (
            <Skeleton className="h-10 w-64" />
          ) : (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {status.provider && status.model ? (
                  <span className="font-mono text-sm font-medium">
                    {status.provider} · {status.model}
                  </span>
                ) : (
                  <span className="text-sm font-medium">Not configured</span>
                )}
                {status.source === 'saved' && <Badge variant="info">chosen here</Badge>}
                {status.source === 'environment' && <Badge variant="muted">server setting</Badge>}
                {status.available ? (
                  <Badge variant="success">available</Badge>
                ) : (
                  <Badge variant="destructive">unavailable</Badge>
                )}
              </div>
              {!status.available && <p className="text-xs text-destructive">{status.unavailable_reason}</p>}
              {status.source === 'saved' && (
                <p className="text-xs text-muted-foreground">
                  Server setting:{' '}
                  {status.environment_provider
                    ? `${status.environment_provider} · ${status.environment_model ?? '(no model)'}`
                    : 'none'}
                </p>
              )}
            </div>
          )}
          <div className="flex gap-2">
            {status?.source === 'saved' && (
              <Button variant="ghost" onClick={handleReset} disabled={reset.isPending}>
                <RotateCcw />
                Use server setting
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditing(true)} disabled={!status}>
              <Pencil />
              Change
            </Button>
          </div>
        </CardContent>
      </Card>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-lg">
          {editing && status && <DecisionModelForm status={status} onDone={() => setEditing(false)} />}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function DecisionModelForm({ status, onDone }: { status: DecisionModelStatus; onDone: () => void }) {
  const { data: providers } = useDecisionProviders()
  const setDecisionModel = useSetDecisionModel()
  const available = providers?.filter((p) => p.available) ?? []
  const unavailable = providers?.filter((p) => !p.available) ?? []
  const [provider, setProvider] = useState(status.provider ?? '')
  const [model, setModel] = useState(status.model ?? '')
  const selectedProvider = available.some((p) => p.name === provider) ? provider : (available[0]?.name ?? '')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setDecisionModel.mutate(
      { provider: selectedProvider, model: model.trim() },
      {
        onSuccess: (saved) => {
          toast.success(
            saved.available ? 'Decision model saved.' : `Saved, but unavailable: ${saved.unavailable_reason}`,
          )
          onDone()
        },
        onError: (err) => toast.error(errorMessage(err, 'Failed to save the decision model.')),
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Decision model</DialogTitle>
        <DialogDescription>
          Overrides the server&apos;s setting for the whole deployment, for gradings started from now on.
        </DialogDescription>
      </DialogHeader>
      {providers && available.length === 0 ? (
        <Alert variant="destructive">
          <AlertTitle>No decision provider is configured on the server</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {unavailable.map((p) => (
                <li key={p.name}>
                  <strong>{p.name}</strong>: {p.unavailable_reason}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Provider">
              <Select value={selectedProvider} onValueChange={setProvider}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {available.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Model identifier" htmlFor="decision-model-identifier">
              <Input
                id="decision-model-identifier"
                required
                autoFocus
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={DECISION_MODEL_PLACEHOLDERS[selectedProvider] ?? ''}
                className="font-mono"
              />
            </Field>
          </div>
          {unavailable.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Not configured: {unavailable.map((p) => `${p.name} (${p.unavailable_reason})`).join('; ')}
            </p>
          )}
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={setDecisionModel.isPending || !selectedProvider || !model.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}
