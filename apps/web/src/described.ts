// What the control under the pointer says of itself, which its
// `aria-description` holds: its name and its key, where it works, or why it
// is dimmed. The status line says it, where a browser would show a tooltip
// of its own, and a screen reader reads it after the control's name.

import { useSyncExternalStore } from 'react'

const SAYS = '[aria-description]'

// The control the mouse is over that says something.
let over: Element | null = null

function subscribe(listener: () => void): () => void {
  const listening = new AbortController()
  const { signal } = listening
  const goOver = (control: Element | null) => {
    if (control === over) return
    over = control
    listener()
  }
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

export function useDescribed(): string | undefined {
  return useSyncExternalStore(subscribe, described)
}
