'use client'

import Combobox from './form/Combobox'
import { Label } from '@/components/ui/label'

/** A list filter: "All <things>" plus one option per record, as a URL param value. */
export default function FilterSelect({
  label,
  allLabel,
  value,
  onChange,
  options,
  className,
}: {
  label: string
  allLabel: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string; hint?: string }[] | undefined
  className?: string
}) {
  return (
    <div className={className ?? 'w-48 space-y-1.5'}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Combobox value={value} onChange={onChange} options={options} clearLabel={allLabel} aria-label={label} />
    </div>
  )
}
