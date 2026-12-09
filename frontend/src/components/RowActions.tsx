'use client'

import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface RowAction {
  label: string
  icon?: LucideIcon
  /** In-app navigation. */
  href?: string
  /** A file the API serves (`Content-Disposition: attachment`): a plain link. */
  download?: string
  onSelect?: () => void
  destructive?: boolean
  disabled?: boolean
  /** Shown as the item's tooltip -- e.g. why it's disabled. */
  title?: string
  /** Draw a separator above this item. */
  separator?: boolean
  hidden?: boolean
}

/**
 * The `⋯` menu at the end of a table row (and next to a detail page's
 * buttons): every per-record action lives here, so a row never mixes loose
 * text buttons with links. Destructive actions go last, after a separator.
 */
export default function RowActions({ actions, label = 'Actions' }: { actions: RowAction[]; label?: string }) {
  const visible = actions.filter((a) => !a.hidden)
  if (visible.length === 0) return null
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={label} data-row-action>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
        {visible.map((action, i) => {
          const Icon = action.icon
          const content = (
            <>
              {Icon && <Icon className="size-4" />}
              {action.label}
            </>
          )
          return (
            <Fragment key={action.label}>
              {(action.separator || (action.destructive && i > 0 && !visible[i - 1].destructive)) && (
                <DropdownMenuSeparator />
              )}
              {action.href ? (
                <DropdownMenuItem asChild disabled={action.disabled} title={action.title}>
                  <Link href={action.href}>{content}</Link>
                </DropdownMenuItem>
              ) : action.download ? (
                <DropdownMenuItem asChild disabled={action.disabled} title={action.title}>
                  <a href={action.download}>{content}</a>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onSelect={action.onSelect}
                  disabled={action.disabled}
                  title={action.title}
                  variant={action.destructive ? 'destructive' : 'default'}
                >
                  {content}
                </DropdownMenuItem>
              )}
            </Fragment>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
