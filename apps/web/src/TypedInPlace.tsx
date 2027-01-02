import type { ComponentProps, ReactNode } from 'react'
import { typedOver } from './names.ts'
import { TypedField } from './TypedField.tsx'

// Something written on the page, typed over where it stands. What is printed stays
// under the field, so that the page keeps its room and paper has the words. A name
// that the app gave gives way to the first letter.
export function TypedInPlace({
  children,
  ...field
}: { children: ReactNode } & ComponentProps<typeof TypedField>) {
  return (
    <span className="in-place">
      <span>{children}</span>
      <TypedField {...field} {...typedOver(field.value)} />
    </span>
  )
}
