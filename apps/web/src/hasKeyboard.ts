// Whether there is a keyboard to give key hints for. A computer with a mouse
// has one. A phone or a tablet may, and nothing says so before a key of it is
// pressed.

import { useSyncExternalStore } from 'react'
import { pressedBy } from './pointer.ts'

let isKeyPressed = false
const listeners = new Set<() => void>()

// A key that goes to a text box may be one of the keys on the screen, which
// come up for nothing else.
function onKeyDown({ target }: KeyboardEvent): void {
  if (target instanceof Element && target.matches('input, textarea')) return
  window.removeEventListener('keydown', onKeyDown, { capture: true })
  isKeyPressed = true
  for (const listener of listeners) listener()
}

// Listens for the first key from the start of the visit, in the library too.
export function listenForKeyboard(): void {
  window.addEventListener('keydown', onKeyDown, { capture: true })
}

export function useHasKeyboard(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => isKeyPressed || pressedBy() === 'keys',
  )
}
