import { useEffect, useEffectEvent } from 'react'
import { appKeyOf } from './appKeys.ts'

// Has what is typed in a box, and not taken yet, taken before anything that the
// box itself never hears of: the key that saves, another screen that comes, and
// the page as it goes, is loaded again, or is put away, after which a phone may
// never run it again. `take` says whether what was typed could be taken. Where
// it couldn't, the key does nothing else, so that why is still there to be read.
export function useTakenBefore(take: () => boolean): void {
  const takeNow = useEffectEvent(take)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (appKeyOf(event) !== 'save' || takeNow()) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onHidden = () => {
      if (document.visibilityState === 'hidden') takeNow()
    }
    const listening = new AbortController()
    // Before what is open is stored, which hears of the same.
    const first = { capture: true, signal: listening.signal }
    window.addEventListener('keydown', onKeyDown, first)
    // A new address is told of by `popstate` first, before the `hashchange` that
    // has another screen come.
    window.addEventListener('popstate', () => takeNow(), first)
    window.addEventListener('pagehide', () => takeNow(), first)
    window.addEventListener('visibilitychange', onHidden, first)
    return () => listening.abort()
  }, [])
}

// The same for a screen whose boxes each take what is typed as they are left.
export function useBoxesLeftBefore(): void {
  useTakenBefore(() => {
    const { activeElement } = document
    if (activeElement instanceof HTMLInputElement) activeElement.blur()
    return true
  })
}
