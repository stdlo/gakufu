// Keeps a row of tools or words whole on any width, by leaving out what it
// needs least and never by cutting something in half.

import { useEffect, useLayoutEffect, type RefObject } from 'react'

// Marks with `data-short` as few of the row's elements as make it fit, in the
// order they are given. The stylesheet says what gives way in one so marked.
function fit(row: HTMLElement, leastNeeded: (row: HTMLElement) => Element[]) {
  const elements = leastNeeded(row)
  for (const element of elements) element.removeAttribute('data-short')
  for (const element of elements) {
    if (row.scrollWidth <= row.clientWidth) return
    element.setAttribute('data-short', '')
  }
}

// Fits the row at each drawing of the component it is in, and when its width
// or its letters change. `leastNeeded` lists what may give way, the least
// needed first, and is the same function at every drawing.
export function useWholeRow(
  row: RefObject<HTMLElement | null>,
  leastNeeded: (row: HTMLElement) => Element[],
): void {
  useLayoutEffect(() => {
    if (row.current) fit(row.current, leastNeeded)
  })
  // A font or a look that arrives changes the size of what is in the row, and
  // not that of the row. An observer that changes the size of what it observes
  // is an error to the browser, so the row is fitted at the next frame.
  useEffect(() => {
    const element = row.current
    if (!element) return
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => fit(element, leastNeeded))
    })
    observer.observe(element)
    // What only holds others has no size of its own.
    for (const one of element.querySelectorAll(':scope > *, .pod > *')) {
      observer.observe(one)
    }
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [row, leastNeeded])
}
