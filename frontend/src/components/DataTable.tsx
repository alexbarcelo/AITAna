'use client'

import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortFn,
  type SortingState,
} from '@tanstack/react-table'
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

/** Numbers numerically, everything else as natural-order text (`item2` < `item10`). */
const mixedSort: SortFn<any, any> = (a, b, id) => {
  const va = a.getValue<string | number | null>(id)
  const vb = b.getValue<string | number | null>(id)
  return typeof va === 'number' && typeof vb === 'number'
    ? va - vb
    : String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true })
}

// Sorting is the only table feature in use; search is a plain pre-filter of
// the rows (it matches on `search.text`, a domain string, not on cell values).
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { mixed: mixedSort },
})

export interface Column<T> {
  id: string
  header: ReactNode
  cell: (row: T) => ReactNode
  /** Makes the column sortable (click its header). `null` sorts last. */
  sortValue?: (row: T) => string | number | null | undefined
  className?: string
  hidden?: boolean
}

/**
 * The one table used by every list page. Its rules (see AGENTS.md "Frontend
 * UI conventions"):
 *
 * 1. A row with a detail page (`rowHref`) is clickable as a whole: hover
 *    background + pointer, and its primary cell should be a real `<Link>`
 *    (so middle-click / open-in-new-tab and keyboard work). Rows without a
 *    detail page get no hover and no pointer -- nothing suggests a click.
 * 2. Per-row actions live in the trailing `actions` cell (`RowActions`'
 *    `⋯` menu), never as loose buttons in other cells.
 * 3. Links to *other* records inside a cell use the `link` class.
 *
 * Clicks on anything interactive inside a row (links, buttons, menus) keep
 * their own behaviour and never trigger the row navigation.
 */
export default function DataTable<T extends RowData>({
  rows,
  columns,
  rowKey,
  rowHref,
  actions,
  loading,
  error,
  empty,
  search,
  toolbar,
  initialSort,
  className,
}: {
  rows: T[] | undefined
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  rowHref?: (row: T) => string | undefined
  actions?: (row: T) => ReactNode
  loading?: boolean
  error?: unknown
  /** Shown instead of the body when there are no rows (after filtering). */
  empty?: ReactNode
  /** Enables the search box; returns the text a row is matched against. */
  search?: { placeholder?: string; text: (row: T) => string }
  /** Extra controls next to the search box (filters, toggles). */
  toolbar?: ReactNode
  initialSort?: { id: string; desc?: boolean }
  className?: string
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [sorting, setSorting] = useState<SortingState>(
    initialSort ? [{ id: initialSort.id, desc: Boolean(initialSort.desc) }] : [],
  )
  const visibleColumns = columns.filter((c) => !c.hidden)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!rows || !q || !search) return rows ?? []
    return rows.filter((row) => search.text(row).toLowerCase().includes(q))
  }, [rows, query, search])

  // Our `Column` is a thin description; TanStack Table does the sorting.
  const columnDefs = useMemo<ColumnDef<typeof features, T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: c.sortValue ?? (() => null),
        enableSorting: Boolean(c.sortValue),
        sortUndefined: 'last',
        sortDescFirst: false,
        sortFn: 'mixed',
      })),
    [columns],
  )
  const table = useTable({
    features,
    columns: columnDefs,
    data: filtered,
    state: { sorting },
    onSortingChange: setSorting,
  })
  const shownRows = table.getRowModel().rows
  const sortOf = (id: string) => table.getColumn(id)?.getIsSorted() || false

  function handleRowClick(e: MouseEvent<HTMLTableRowElement>, href: string | undefined) {
    if (!href) return
    const target = e.target as HTMLElement
    if (target.closest('a, button, input, select, textarea, label, [role="menuitem"], [data-row-action]')) return
    // Selecting text shouldn't navigate away.
    if (window.getSelection()?.toString()) return
    if (e.metaKey || e.ctrlKey) window.open(href, '_blank')
    else router.push(href)
  }

  const colSpan = visibleColumns.length + (actions ? 1 : 0)

  return (
    <div className={cn('space-y-3', className)}>
      {(search || toolbar) && (
        <div className="flex flex-wrap items-end gap-3">
          {search && (
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={search.placeholder ?? 'Search...'}
                className="pl-8"
                aria-label="Search"
              />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow className="hover:bg-transparent">
              {visibleColumns.map((column) => (
                <TableHead
                  key={column.id}
                  className={cn('text-xs font-medium text-muted-foreground', column.className)}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => table.getColumn(column.id)?.toggleSorting(undefined, false)}
                      className="-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground"
                    >
                      {column.header}
                      {sortOf(column.id) ? (
                        sortOf(column.id) === 'desc' ? (
                          <ArrowDown className="size-3.5" />
                        ) : (
                          <ArrowUp className="size-3.5" />
                        )
                      ) : (
                        <ChevronsUpDown className="size-3.5 opacity-40" />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </TableHead>
              ))}
              {actions && <TableHead className="w-12" aria-label="Actions" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !rows
              ? Array.from({ length: 4 }, (_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    {Array.from({ length: colSpan }, (_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full max-w-40" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : null}
            {error && !rows ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={colSpan} className="py-8 text-center text-destructive">
                  {error instanceof Error ? error.message : 'Failed to load.'}
                </TableCell>
              </TableRow>
            ) : null}
            {rows && shownRows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={colSpan} className="py-10 text-center text-muted-foreground">
                  {query ? 'Nothing matches this search.' : (empty ?? 'Nothing here yet.')}
                </TableCell>
              </TableRow>
            )}
            {shownRows.map(({ original: row }) => {
              const href = rowHref?.(row)
              return (
                <TableRow
                  key={rowKey(row)}
                  onClick={(e) => handleRowClick(e, href)}
                  className={cn(href ? 'cursor-pointer hover:bg-accent/60' : 'hover:bg-transparent')}
                >
                  {visibleColumns.map((column) => (
                    <TableCell key={column.id} className={column.className}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  {actions && <TableCell className="w-12 text-right">{actions(row)}</TableCell>}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

/** The primary cell of a clickable row: a real link (client navigation,
 * open-in-new-tab, keyboard), styled as strong text -- the whole row is the
 * click target, this is just its accessible handle. */
export function PrimaryCell({ href, children, sub }: { href?: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      {href ? (
        <Link href={href} className="font-medium text-foreground underline-offset-4 hover:underline">
          {children}
        </Link>
      ) : (
        <span className="font-medium">{children}</span>
      )}
      {sub && <div className="truncate font-mono text-xs text-muted-foreground">{sub}</div>}
    </div>
  )
}
