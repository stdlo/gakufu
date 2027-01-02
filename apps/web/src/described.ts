// What the control under the pointer says of itself. Its `aria-description`
// holds its name and its key, where it works, or why it is dimmed, and a screen
// reader reads it after the control's name. Where a browser would show a tooltip
// of its own, the status line says it over a score, and `PointedAt.tsx` anywhere
// else.

import { useLayoutEffect, useSyncExternalStore } from 'react'

const SAYS = '[aria-description], button, a'

// The control the mouse is over.
let over: Element | null = null
// Whether the mouse went there after the last press of it or of a key, and after
// the last notice, so that a press on a control has its answer read.
let isSince = false

const listeners = new Set<() => void>()
let following: AbortController | undefined

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) follow()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    following?.abort()
    over = null
  }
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

function follow(): void {
  following = new AbortController()
  const { signal } = following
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
  for (const type of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(type, answer, {
      capture: true,
      passive: true,
      signal,
    })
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
  useLayoutEffect(() => {
    if (notice) answer()
  }, [notice])
  return useSyncExternalStore(subscribe, () =>
    !notice || isSince ? described() : undefined,
  )
}

// Whether no word is on a control: a name for a screen reader alone is drawn a
// pixel wide.
function isSign(control: Element): boolean {
  return [...control.childNodes].every(
    (part) =>
      !part.textContent?.trim() ||
      (part instanceof Element && part.getBoundingClientRect().width <= 1),
  )
}

// What a control says of itself, or for one that is a sign alone, its name.
export function saidOf(control: Element): string | undefined {
  const says = control.getAttribute('aria-description')
  if (says || !isSign(control)) return says ?? undefined
  return control.ariaLabel ?? control.textContent?.trim()
}

// The control that the mouse went to last, until it or a key is pressed.
export function usePointedAt(): Element | null {
  return useSyncExternalStore(subscribe, () =>
    isSince && over?.isConnected ? over : null,
  )
}
