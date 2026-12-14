import { Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

/**
 * The three page templates. Every view's root is one of them, so spacing and
 * widths are defined here once. Each starts with `PageHeader`:
 *
 * - `ListPage`: header, then filters/`DataTable` (+ dialogs for create/edit).
 * - `DetailPage`: header with breadcrumbs, then sections as cards.
 * - `FormPage`: header, then one `<form>` in a card, primary button bottom right.
 */
export function ListPage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('space-y-6', className)}>{children}</div>
}

export function DetailPage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('space-y-6', className)}>{children}</div>
}

export function FormPage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('space-y-6 [&_form]:max-w-2xl', className)}>{children}</div>
}

/** A page that failed to load. */
export function PageError({ message }: { message: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 animate-spin text-muted-foreground', className)} aria-label="Loading" />
}

/** Nothing to show yet: a title, one line on what goes here, and the action. */
export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}
