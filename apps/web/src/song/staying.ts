// Keeps an open song where it is while something typed would go with it.

import { useEffect, useEffectEvent } from 'react'

// While `isNeeded`, the browser asks before the page is closed or loaded again,
// and a way to another screen of the app calls `onStay` in place of going
// there. A browser that can't stop its own Back goes there all the same.
export function useStaying(isNeeded: boolean, onStay: () => void): void {
  const stayed = useEffectEvent(onStay)
  useEffect(() => {
    if (!isNeeded) return undefined
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    const stay = (event: NavigateEvent) => {
      if (!event.destination.sameDocument || !event.cancelable) return
      event.preventDefault()
      stayed()
    }
    window.addEventListener('beforeunload', ask)
    // Not every browser has it yet.
    const canStay = 'navigation' in window
    if (canStay) navigation.addEventListener('navigate', stay)
    return () => {
      window.removeEventListener('beforeunload', ask)
      if (canStay) navigation.removeEventListener('navigate', stay)
    }
  }, [isNeeded])
}
