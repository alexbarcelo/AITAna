'use client'

import type { ReactNode } from 'react'
import { Controller, type ControllerRenderProps, type FieldPath, type FieldValues, type Control } from 'react-hook-form'
import Field from '../Field'

/**
 * A react-hook-form field in the project's one form layout: label, control,
 * hint, and the validation error in place of the hint. The control comes from
 * `children`, given the field's `value`/`onChange`/`id`:
 *
 *   <FormField control={form.control} name="rubricId" label="Rubric">
 *     {({ field, id }) => <Combobox id={id} value={field.value} onChange={field.onChange} ... />}
 *   </FormField>
 */
export default function FormField<T extends FieldValues, N extends FieldPath<T>>({
  control,
  name,
  label,
  hint,
  className,
  children,
}: {
  control: Control<T>
  name: N
  label: ReactNode
  hint?: ReactNode
  className?: string
  children: (props: { field: ControllerRenderProps<T, N>; id: string; invalid: boolean }) => ReactNode
}) {
  const id = `field-${name}`
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} htmlFor={id} hint={hint} error={fieldState.error?.message} className={className}>
          {children({ field, id, invalid: fieldState.invalid })}
        </Field>
      )}
    />
  )
}
