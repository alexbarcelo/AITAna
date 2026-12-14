'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import FormField from './form/FormField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

const schema = z.object({ name: z.string().trim().min(1, 'Enter a name.'), slug: z.string() })
type Values = z.infer<typeof schema>

/**
 * Create / edit dialog for the two `{name, slug}` records -- courses and
 * editions. A blank slug is derived from the name server-side (`slugify`).
 */
export default function NameSlugDialog({
  open,
  onOpenChange,
  title,
  description,
  namePlaceholder,
  initial,
  pending,
  submitLabel,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  namePlaceholder?: string
  initial?: { name: string; slug: string }
  pending: boolean
  submitLabel: string
  /** Call `done()` once saved to close the dialog. */
  onSubmit: (values: { name: string; slug?: string }, done: () => void) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <NameSlugForm
            title={title}
            description={description}
            namePlaceholder={namePlaceholder}
            initial={initial}
            pending={pending}
            submitLabel={submitLabel}
            onCancel={() => onOpenChange(false)}
            onSubmit={(values) => onSubmit(values, () => onOpenChange(false))}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function NameSlugForm({
  title,
  description,
  namePlaceholder,
  initial,
  pending,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  title: string
  description?: string
  namePlaceholder?: string
  initial?: { name: string; slug: string }
  pending: boolean
  submitLabel: string
  onCancel: () => void
  onSubmit: (values: { name: string; slug?: string }) => void
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: initial?.name ?? '', slug: initial?.slug ?? '' },
  })
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={form.handleSubmit((v) => onSubmit({ name: v.name.trim(), slug: v.slug.trim() || undefined }))}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <FormField control={form.control} name="name" label="Name">
        {({ field, id }) => <Input id={id} autoFocus placeholder={namePlaceholder} {...field} />}
      </FormField>
      <FormField
        control={form.control}
        name="slug"
        label="Slug"
        hint="The identifier rubric YAML files refer to. Leave blank to derive it from the name."
      >
        {({ field, id }) => <Input id={id} placeholder="derived from the name" className="font-mono" {...field} />}
      </FormField>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving...' : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
