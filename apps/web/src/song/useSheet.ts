// Where a song is scrolled to: it stays at the line that is read when the words
// change size, and is turned by a screenful as a score is.

import { useEffect, type RefObject } from 'react'
import { turnedBack, turnedOn } from '../turning.ts'

// The lines of the sheet, and what stands between them.
const LINES = '.page > section > *, .page > section > details > *'

type Place = { element: Element; top: number }

function linesOf(sheet: HTMLElement): Element[] {
  return [...sheet.querySelectorAll(LINES)].filter((element) =>
    element.checkVisibility(),
  )
}

function heightOf(sheet: HTMLElement, selector: string): number {
  const bars = sheet.querySelector(selector)
  return bars?.checkVisibility({ visibilityProperty: true })
    ? bars.clientHeight
    : 0
}

// The part of the sheet that no bar lies over, in the window's pixels.
function inSight(sheet: HTMLElement): { top: number; height: number } {
  const over = heightOf(sheet, '.song-head')
  const under = heightOf(sheet, '.song-foot')
  return {
    top: sheet.getBoundingClientRect().top + over,
    height: sheet.clientHeight - over - under,
  }
}

// Turns a sheet by a screenful, so that the last line that was read is at the
// top of the next.
export function turnSheet(sheet: HTMLElement, direction: 1 | -1): void {
  const { top: seenFrom, height } = inSight(sheet)
  const from = seenFrom - sheet.scrollTop
  const lines = linesOf(sheet).map((element) => {
    const { top, bottom } = element.getBoundingClientRect()
    return { top: top - from, bottom: bottom - from }
  })
  const end = lines.at(-1)?.bottom ?? 0
  const top =
    direction === 1
      ? turnedOn(lines, sheet.scrollTop, height, end)
      : turnedBack(lines, sheet.scrollTop, height)
  if (top !== undefined) sheet.scrollTop = top
}

export function useSteadyPlace(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const sheet = ref.current
    const page = sheet?.querySelector('.page')
    if (!sheet || !page) return
    let place: Place | undefined
    const note = () => {
      const { top } = inSight(sheet)
      // From its start a song is seen from its title on.
      const element =
        sheet.scrollTop > 0
          ? linesOf(sheet).find(
              (line) => line.getBoundingClientRect().bottom > top,
            )
          : undefined
      place = element && { element, top: element.getBoundingClientRect().top }
    }
    const observer = new ResizeObserver(() => {
      if (!place?.element.isConnected) return note()
      sheet.scrollTop += place.element.getBoundingClientRect().top - place.top
    })
    observer.observe(page)
    sheet.addEventListener('scroll', note, { passive: true })
    return () => {
      observer.disconnect()
      sheet.removeEventListener('scroll', note)
    }
  }, [ref])
}
