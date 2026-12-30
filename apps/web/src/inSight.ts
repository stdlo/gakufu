// Keeps what is worked on in sight in a box beside the score that scrolls.

import { useEffect, type RefObject } from 'react'

// Shows it whenever it is another, which `what` tells, and whenever the box
// has another size, as when the piano keys take room from it. `show` scrolls
// the box, and is the same function at every drawing.
export function useInSight(
  box: RefObject<HTMLElement | null>,
  show: (box: HTMLElement) => void,
  what: string | number | undefined,
): void {
  useEffect(() => {
    const element = box.current
    if (!element) return
    // An observer tells the size that the box starts with too.
    const observer = new ResizeObserver(() => show(element))
    observer.observe(element)
    return () => observer.disconnect()
  }, [box, show, what])
}
