'use client'

import { Check, ChevronsUpDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface ComboboxOption {
  value: string
  label: string
  /** Secondary text shown at the right (an id, a slug...); also searched. */
  hint?: string
}

/**
 * The one picker for records (student, rubric, course, edition...): a
 * searchable list in a popover. `value` is `''` when nothing is picked.
 * `clearLabel` adds a first entry that resets the value ("All courses",
 * "No edition"); without it the value can only be changed, not cleared.
 * Use `Select` only for short fixed enums.
 */
export default function Combobox({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  clearLabel,
  disabled,
  id,
  'aria-label': ariaLabel,
  className,
}: {
  value: string
  onChange: (value: string) => void
  options: ComboboxOption[] | undefined
  placeholder?: ReactNode
  searchPlaceholder?: string
  clearLabel?: string
  disabled?: boolean
  id?: string
  'aria-label'?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = options?.find((o) => o.value === value)

  function pick(next: string) {
    onChange(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            'w-full justify-between font-normal',
            !selected && !(clearLabel && !value) && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">
            {selected ? selected.label : clearLabel && !value ? clearLabel : placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-56 p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>Nothing found.</CommandEmpty>
            {clearLabel && (
              <CommandItem value={`__clear__ ${clearLabel}`} onSelect={() => pick('')}>
                <Check className={cn('size-4', value === '' ? 'opacity-100' : 'opacity-0')} />
                {clearLabel}
              </CommandItem>
            )}
            {options?.map((o) => (
              <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ''}`} onSelect={() => pick(o.value)}>
                <Check className={cn('size-4', o.value === value ? 'opacity-100' : 'opacity-0')} />
                <span className="flex-1 truncate">{o.label}</span>
                {o.hint && <span className="font-mono text-xs text-muted-foreground">{o.hint}</span>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
