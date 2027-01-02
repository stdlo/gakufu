import { use, useEffect, useEffectEvent } from 'react'
import { hasOpened } from '../leaving.ts'
import { InWindow } from './inWindow.ts'

// Whether a key is typed into something, or presses what it is on.
function belongsToControl({ key, target }: KeyboardEvent): boolean {
  if (!(target instanceof Element)) return false
  const typed = 'input:not([type=range]), select, textarea'
  const pressed = `${typed}, button, a, summary`
  return target.closest(key === ' ' ? pressed : typed) !== null
}

// A key with those that are held with it, as "Ctrl+Shift+z". The command key of a
// Mac is Ctrl here.
function nameOf(event: KeyboardEvent): string {
  const held = [
    (event.ctrlKey || event.metaKey) && 'Ctrl+',
    event.altKey && 'Alt+',
    event.shiftKey && 'Shift+',
  ]
  return held.filter(Boolean).join('') + event.key.toLowerCase()
}

// Answers keys wherever the focus is on a tool, by the names the browser gives
// them. One with Shift is also the key alone where that has no answer of its
// own, since a "+" takes it. Only an arrow acts again while it is held down. In a
// window it answers only those pressed there, which then go no further: every
// other is for what the window is over.
export function useToolKeys(keys: Record<string, () => void>): void {
  const ofWindow = use(InWindow)
  const press = useEffectEvent((event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    const isCommand = event.ctrlKey || event.metaKey || event.altKey
    const act = keys[nameOf(event)] ?? (isCommand ? undefined : keys[key])
    if (!act || belongsToControl(event) || hasOpened()) return
    event.preventDefault()
    if (ofWindow) event.stopPropagation()
    if (!event.repeat || key.startsWith('arrow')) act()
  })
  useEffect(() => {
    const answers = ofWindow?.current ?? window
    const watching = new AbortController()
    answers.addEventListener(
      'keydown',
      (event) => {
        if (event instanceof KeyboardEvent) press(event)
      },
      { signal: watching.signal },
    )
    return () => watching.abort()
  }, [ofWindow])
}
