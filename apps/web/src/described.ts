// What the control under the pointer says of itself, which its
// `aria-description` holds: its name and its key, where it works, or why it
// is dimmed. The status line says it, where a browser would show a tooltip
// of its own, and a screen reader reads it after the control's name.

import { useLayoutEffect, useSyncExternalStore } from 'react'

const SAYS = '[aria-description]'

// The control the mouse is over that says something.
let over: Element | null = null
// Whether the mouse went there after the last press of it or of a key, and after
// the last notice, so that a press on a control has its answer read.
let isSince = false

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function changed(): void {
  for (const listener of listeners) listener()
}

function goOver(control: Element | null): void {
  if (control === over) return
  over = control
  isSince = true
  changed()
}

function answer(): void {
  isSince = false
  changed()
}

function follow(): () => void {
  const listening = new AbortController()
  const { signal } = listening
  document.addEventListener(
    'pointerover',
    ({ target, pointerType }) => {
      const isMouse = pointerType === 'mouse' && target instanceof Element
      goOver(isMouse ? target.closest(SAYS) : null)
    },
    { signal },
  )
  // A pointer that left the window is over nothing.
  document.documentElement.addEventListener(
    'pointerleave',
    () => goOver(null),
    { signal },
  )
  window.addEventListener('pointerdown', answer, { capture: true, signal })
  window.addEventListener('keydown', answer, { capture: true, signal })
  return () => {
    listening.abort()
    over = null
  }
}

// Read from the control as it is now: a press may change what it says, and
// may take it off the page.
function described(): string | undefined {
  const says = over?.isConnected ? over.getAttribute('aria-description') : null
  return says ?? undefined
}

// What the control under the mouse says, which takes the place of a notice only
// where the mouse went there after it.
export function useDescribed(notice: string | undefined): string | undefined {
  useLayoutEffect(follow, [])
  useLayoutEffect(() => {
    if (notice) answer()
  }, [notice])
  return useSyncExternalStore(subscribe, () =>
    !notice || isSince ? described() : undefined,
  )
}
