import type { KeyboardEvent } from 'react'

type Steps = Partial<Record<string, 1 | -1>>

const STEPS: Steps = { ArrowDown: 1, ArrowUp: -1 }
// Where some of its items stand side by side.
const STEPS_ACROSS: Steps = { ...STEPS, ArrowRight: 1, ArrowLeft: -1 }

// Takes the keyboard from item to item of a menu with the arrow keys, and from
// its last round to its first.
export function goThroughMenu(
  event: KeyboardEvent<HTMLElement>,
  isAcross = false,
): void {
  const step = (isAcross ? STEPS_ACROSS : STEPS)[event.key]
  if (!step) return
  event.preventDefault()
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]'),
  ]
  const at = items.findIndex((item) => item === document.activeElement)
  items[(at + step + items.length) % items.length]?.focus()
}
