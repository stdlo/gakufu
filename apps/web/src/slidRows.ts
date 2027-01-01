// Slides the rows of a list to where a change has put them. A row that is
// deleted or put back, a book that is opened, and another order leave rows in
// new places, and the eye keeps the row it was on.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

// How far down its list each row stood when the list was last drawn, which
// what moves the whole list leaves as it is.
type Tops = Map<HTMLElement, number>

function topsOf(list: HTMLElement | null): Tops {
  const rows = [...(list?.children ?? [])].filter(
    (row) => row instanceof HTMLElement,
  )
  const listTop = rows[0]?.offsetParent === list ? 0 : (list?.offsetTop ?? 0)
  return new Map(rows.map((row) => [row, row.offsetTop - listTop]))
}

// Whether any of a row is on the screen, there or as far from there as it
// comes from.
function isInSight(row: HTMLElement, from: number): boolean {
  const { top, bottom } = row.getBoundingClientRect()
  return (
    Math.min(top, top + from) < innerHeight &&
    Math.max(bottom, bottom + from) > 0
  )
}

// A time as a stylesheet has it, `140ms` or `.14s`, in milliseconds.
function millisecondsOf(time: string): number {
  return Number.parseFloat(time) * (time.trim().endsWith('ms') ? 1 : 1000)
}

// Slides each row of the list that is drawn in another place than before,
// from there. The page has them in their new places at once, and only what is
// drawn of them follows, which is where a press in that time finds them. A
// slide is added to one that still runs, so
// a second change goes on from where the first had brought a row. Rows that
// are found by other words are another list, and stand at once.
export function useSlidRows(
  list: RefObject<HTMLElement | null>,
  found: string,
): void {
  const drawn = useRef<{ found: string; tops: Tops }>(undefined)
  useLayoutEffect(() => {
    const before = drawn.current
    const tops = topsOf(list.current)
    drawn.current = { found, tops }
    if (
      !list.current ||
      before?.found !== found ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const style = getComputedStyle(list.current)
    const timing = {
      duration: millisecondsOf(style.getPropertyValue('--motion')),
      easing: style.getPropertyValue('--motion-rest'),
      composite: 'add',
    } as const
    for (const [row, top] of tops) {
      const from = (before.tops.get(row) ?? top) - top
      if (from !== 0 && isInSight(row, from)) {
        row.animate({ translate: [`0 ${from}px`, '0 0'] }, timing)
      }
    }
  })
  // A row that grows by itself, as with a note under it, moves those under
  // it with no drawing of the list, and they are then where they stand.
  useEffect(() => {
    const element = list.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      if (drawn.current) drawn.current.tops = topsOf(element)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [list])
}
