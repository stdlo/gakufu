// Android's own way back, a swipe from the edge of the screen or a button
// under it. In any app it closes what is open over the screen before it leaves
// the screen. A browser hands it on through `CloseWatcher`, and does so itself
// for a popover that it closes. One without it leaves the screen, as ever.

import { useEffect, useEffectEvent } from 'react'
import { isAndroid } from './pointer.ts'

// Whether the browser says when the system's way back is taken. It says the
// same then of Escape on a keyboard that is joined to the device.
export function hearsBack(): boolean {
  return isAndroid() && 'CloseWatcher' in window
}

// Calls `onBack` when the system's way back is taken while something is open.
export function useSystemBack(isOpen: boolean, onBack: () => void): void {
  const goBack = useEffectEvent(onBack)
  useEffect(() => {
    if (!isOpen || !hearsBack()) return
    let watcher: CloseWatcher
    // A watcher hears it once, and what is open may only have gone back a step.
    const watch = () => {
      watcher = new CloseWatcher()
      watcher.addEventListener('close', () => {
        watch()
        goBack()
      })
    }
    watch()
    return () => watcher.destroy()
  }, [isOpen])
}
