import { useLayoutEffect, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'

// How wide a box is, in CSS pixels, for what is drawn to its width. It is
// nothing until the box is on the page, which is before it is seen.
export function useWidth(box: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const read = () => setWidth(element.clientWidth)
    read()
    // It is drawn anew before what holds it is measured.
    const observer = new ResizeObserver(() => flushSync(read))
    observer.observe(element)
    return () => observer.disconnect()
  }, [box])
  return width
}
