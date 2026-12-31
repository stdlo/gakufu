import { useLayoutEffect, useRef, type RefObject } from 'react'

// Holds a box at the greatest height that what is in it has had, so that it
// does not jump as the notes shown go by. Something else shown, or another
// width, starts anew. The box has one child, whose height is measured, and what
// it stands in has the width, whether or not that shows a scroll bar. Nothing is
// held where `shows` is undefined.
export function useHeldHeight(
  shows: string | undefined,
): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const holder = box.current
    if (shows === undefined) return
    const content = holder?.firstElementChild
    const outer = holder?.parentElement
    if (!holder || !outer || !(content instanceof HTMLElement)) return
    let width = 0
    let height = 0
    const observer = new ResizeObserver(() => {
      if (outer.offsetWidth !== width) height = 0
      width = outer.offsetWidth
      height = Math.max(height, content.offsetHeight)
      holder.style.minHeight = `${height}px`
    })
    observer.observe(content)
    return () => {
      observer.disconnect()
      holder.style.minHeight = ''
    }
  }, [shows])
  return box
}
