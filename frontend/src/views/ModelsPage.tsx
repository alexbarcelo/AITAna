'use client'

import { BadgeCheck, CheckCircle2, Gauge, Plus, Star, StarOff, Trash2 } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { toast } from 'sonner'
import {
  errorMessage,
  useCreateLlmModel,
  useCreateDecisionModel,
  useDecisionProviders,
  useDeleteDecisionModel,
  useSetDefaultDecisionModel,
  useDeleteLlmModel,
  useLlmProviders,
  useSetDefaultLlmModel,
  useSetFavoriteLlmModel,
  useUpdateLlmModel,
} from '../api/hooks'
import { REASONING_EFFORTS, type DecisionModel, type LlmModel, type ReasoningEffort } from '../api/types'
import { useConfirm } from '../components/ConfirmDialog'
import DataTable, { type Column } from '../components/DataTable'
import { NONE } from '../components/Field'
import FormField from '../components/form/FormField'
import { ListPage } from '../components/page/Page'
import PageHeader from '../components/PageHeader'
import RowActions from '../components/RowActions'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { decisionModelLabel, modelLabel, useActiveModel } from '../lib/activeModel'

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
    <ListPage>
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
    </ListPage>
  )
}

const effortSchema = z.object({ reasoningEffort: z.custom<ReasoningEffort | null>() })

function EditEffortForm({ model, onDone }: { model: LlmModel; onDone: () => void }) {
  const updateModel = useUpdateLlmModel()
  const form = useForm<{ reasoningEffort: ReasoningEffort | null }>({
    resolver: zodResolver(effortSchema),
    defaultValues: { reasoningEffort: model.reasoning_effort ?? null },
  })
  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit((v) =>
        updateModel.mutate(
          { modelId: model.id, reasoningEffort: v.reasoningEffort },
          { onSuccess: onDone, onError: (err) => toast.error(errorMessage(err, 'Update failed.')) },
        ),
      )}
    >
      <DialogHeader>
        <DialogTitle>Reasoning effort</DialogTitle>
        <DialogDescription>{modelLabel(model)}</DialogDescription>
      </DialogHeader>
      <FormField
        control={form.control}
        name="reasoningEffort"
        label="Effort"
        hint="Applies to gradings started from now on."
      >
        {({ field }) => <ReasoningEffortSelect value={field.value} onChange={field.onChange} />}
      </FormField>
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

const addModelSchema = z.object({
  provider: z.string(),
  model: z.string().trim().min(1, 'Enter the model identifier.'),
  reasoningEffort: z.custom<ReasoningEffort | null>(),
  isDefault: z.boolean(),
  isFavorite: z.boolean(),
})
type AddModelValues = {
  provider: string
  model: string
  reasoningEffort: ReasoningEffort | null
  isDefault: boolean
  isFavorite: boolean
}

function AddModelForm({ onDone }: { onDone: () => void }) {
  const { data: providers } = useLlmProviders()
  const createModel = useCreateLlmModel()
  const available = providers?.filter((p) => p.available) ?? []
  const unavailable = providers?.filter((p) => !p.available) ?? []

  const form = useForm<AddModelValues>({
    resolver: zodResolver(addModelSchema),
    defaultValues: { provider: '', model: '', reasoningEffort: null, isDefault: false, isFavorite: false },
  })
  // Falls back to the first usable provider until one is picked explicitly.
  const provider = useWatch({ control: form.control, name: 'provider' })
  const selectedProvider = available.some((p) => p.name === provider) ? provider : (available[0]?.name ?? '')

  function onSubmit(v: AddModelValues) {
    if (!selectedProvider) return toast.error('No usable provider.')
    createModel.mutate(
      {
        provider: selectedProvider,
        model: v.model.trim(),
        reasoning_effort: v.reasoningEffort,
        is_default: v.isDefault,
        is_favorite: v.isFavorite,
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
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
            <FormField control={form.control} name="provider" label="Provider">
              {({ field, id }) => (
                <Select value={selectedProvider} onValueChange={field.onChange}>
                  <SelectTrigger id={id} className="w-full">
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
              )}
            </FormField>
            <FormField control={form.control} name="model" label="Model identifier">
              {({ field, id }) => (
                <Input
                  id={id}
                  autoFocus
                  placeholder={MODEL_PLACEHOLDERS[selectedProvider] ?? ''}
                  className="font-mono"
                  {...field}
                />
              )}
            </FormField>
          </div>
          <FormField control={form.control} name="reasoningEffort" label="Reasoning effort">
            {({ field }) => <ReasoningEffortSelect value={field.value} onChange={field.onChange} />}
          </FormField>
          <div className="flex gap-6">
            <FormField control={form.control} name="isDefault" label="Default">
              {({ field, id }) => (
                <Checkbox id={id} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              )}
            </FormField>
            <FormField control={form.control} name="isFavorite" label="Favorite">
              {({ field, id }) => (
                <Checkbox id={id} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              )}
            </FormField>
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
        <Button type="submit" disabled={createModel.isPending || !selectedProvider}>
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

/** Same table as the grading models, for the decision models (there may be several). */
function DecisionModelSection() {
  const { decisionModels, activeDecisionModel, setActiveDecisionModelId } = useActiveModel()
  const setDefault = useSetDefaultDecisionModel()
  const deleteModel = useDeleteDecisionModel()
  const confirm = useConfirm()
  const [adding, setAdding] = useState(false)

  const onError = (fallback: string) => (err: unknown) => toast.error(errorMessage(err, fallback))

  async function handleDelete(model: DecisionModel) {
    const ok = await confirm({
      title: `Delete ${decisionModelLabel(model)}?`,
      description: 'It disappears from every picker. Decisions it already made are kept.',
      destructive: true,
    })
    if (ok) deleteModel.mutate(model.id, { onError: onError('Delete failed.') })
  }

  const columns: Column<DecisionModel>[] = [
    {
      id: 'model',
      header: 'Model',
      cell: (m) => (
        <div className="min-w-0">
          <span className="font-mono text-sm font-medium">{m.model}</span>
          {!m.available && <div className="text-xs text-warning">Unavailable: {m.unavailable_reason}</div>}
        </div>
      ),
      sortValue: (m) => m.model,
    },
    { id: 'provider', header: 'Provider', cell: (m) => m.provider, sortValue: (m) => m.provider },
    {
      id: 'status',
      header: 'Status',
      cell: (m) => (
        <div className="flex flex-wrap gap-1">
          {m.id === activeDecisionModel?.id && <Badge variant="default">active here</Badge>}
          {m.is_default && <Badge variant="info">default</Badge>}
        </div>
      ),
    },
  ]

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg">Decision models</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            A decision model picks every graded answer&apos;s level from the grading LLM&apos;s feedback (it never sees
            the LLM&apos;s own level). The one marked <strong>active here</strong> decides everything started from this
            browser
            {activeDecisionModel ? (
              <>
                {' '}
                (now <span className="font-mono">{decisionModelLabel(activeDecisionModel)}</span>)
              </>
            ) : null}
            ; other browsers use the <strong>default</strong>. Without a usable one, grades keep the LLM&apos;s level,
            marked as undecided.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus />
          Add decision model
        </Button>
      </div>

      <DataTable
        rows={decisionModels}
        columns={columns}
        rowKey={(m) => m.id}
        loading={!decisionModels}
        empty="No decision models yet -- add one so levels are decided, not just proposed."
        actions={(m) => (
          <RowActions
            label={decisionModelLabel(m)}
            actions={[
              {
                label: 'Use in this browser',
                icon: CheckCircle2,
                onSelect: () => setActiveDecisionModelId(m.id),
                disabled: !m.available || m.id === activeDecisionModel?.id,
              },
              {
                label: 'Make default',
                icon: BadgeCheck,
                onSelect: () => setDefault.mutate(m.id, { onError: onError('Failed to set the default.') }),
                disabled: m.is_default,
              },
              { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => handleDelete(m), separator: true },
            ]}
          />
        )}
      />

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          {adding && <AddDecisionModelForm onDone={() => setAdding(false)} />}
        </DialogContent>
      </Dialog>
    </section>
  )
}

const decisionSchema = z.object({
  provider: z.string(),
  model: z.string().trim().min(1, 'Enter the model identifier.'),
  isDefault: z.boolean(),
})
type DecisionValues = z.infer<typeof decisionSchema>

function AddDecisionModelForm({ onDone }: { onDone: () => void }) {
  const { data: providers } = useDecisionProviders()
  const createModel = useCreateDecisionModel()
  const available = providers?.filter((p) => p.available) ?? []
  const unavailable = providers?.filter((p) => !p.available) ?? []
  const form = useForm<DecisionValues>({
    resolver: zodResolver(decisionSchema),
    defaultValues: { provider: '', model: '', isDefault: false },
  })
  // Falls back to the first usable provider until one is picked explicitly.
  const provider = useWatch({ control: form.control, name: 'provider' })
  const selectedProvider = available.some((p) => p.name === provider) ? provider : (available[0]?.name ?? '')

  function onSubmit(v: DecisionValues) {
    if (!selectedProvider) return toast.error('No usable provider.')
    createModel.mutate(
      { provider: selectedProvider, model: v.model.trim(), is_default: v.isDefault },
      {
        onSuccess: () => {
          toast.success('Decision model added.')
          onDone()
        },
        onError: (err) => toast.error(errorMessage(err, 'Failed to add the decision model.')),
      },
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Add a decision model</DialogTitle>
        <DialogDescription>Register a decision model of a configured provider.</DialogDescription>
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
            <FormField control={form.control} name="provider" label="Provider">
              {({ field, id }) => (
                <Select value={selectedProvider} onValueChange={field.onChange}>
                  <SelectTrigger id={id} className="w-full">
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
              )}
            </FormField>
            <FormField control={form.control} name="model" label="Model identifier">
              {({ field, id }) => (
                <Input
                  id={id}
                  autoFocus
                  placeholder={DECISION_MODEL_PLACEHOLDERS[selectedProvider] ?? ''}
                  className="font-mono"
                  {...field}
                />
              )}
            </FormField>
          </div>
          <FormField control={form.control} name="isDefault" label="Default">
            {({ field, id }) => (
              <Checkbox id={id} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
            )}
          </FormField>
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
        <Button type="submit" disabled={createModel.isPending || !selectedProvider}>
          Add decision model
        </Button>
      </DialogFooter>
    </form>
  )
}
