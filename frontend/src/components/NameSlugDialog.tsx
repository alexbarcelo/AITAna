'use client'

import { useState } from 'react'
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
import { Label } from '@/components/ui/label'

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
  const [name, setName] = useState(initial?.name ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({ name: name.trim(), slug: slug.trim() || undefined })
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="record-name">Name</Label>
        <Input
          id="record-name"
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={namePlaceholder}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="record-slug">Slug</Label>
        <Input
          id="record-slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder="derived from the name"
          className="font-mono"
        />
        <p className="text-xs text-muted-foreground">
          The identifier rubric YAML files refer to. Leave blank to derive it from the name.
        </p>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? 'Saving...' : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
