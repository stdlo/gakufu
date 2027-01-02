import { useSyncExternalStore } from 'react'

// The widest a page is, in CSS pixels, that has the circle in its middle.
export const NARROW = 660

function subscribe(listener: () => void): () => void {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

// How large the browser's window is, in pixels.
export function useWindowSize(): { width: number; height: number } {
  return {
    width: useSyncExternalStore(subscribe, () => window.innerWidth),
    height: useSyncExternalStore(subscribe, () => window.innerHeight),
  }
}
