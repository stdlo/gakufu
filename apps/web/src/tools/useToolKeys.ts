import { useEffect, useEffectEvent } from 'react'
import { hasOpened } from '../leaving.ts'

// Whether a key is typed into something, or presses what it is on.
function belongsToControl({ key, target }: KeyboardEvent): boolean {
  if (!(target instanceof Element)) return false
  const typed = 'input:not([type=range]), select, textarea'
  const pressed = `${typed}, button, a, summary`
  return target.closest(key === ' ' ? pressed : typed) !== null
}

// Answers keys wherever the focus is on a tool, by the names the browser gives
// them.
export function useToolKeys(keys: Record<string, () => void>): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    const isCommand = event.ctrlKey || event.metaKey || event.altKey
    const act = keys[event.key.toLowerCase()]
    if (!act || isCommand || belongsToControl(event) || hasOpened()) return
    event.preventDefault()
    if (!event.repeat) act()
  })
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => press(event)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
