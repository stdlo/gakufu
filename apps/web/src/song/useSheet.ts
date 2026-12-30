// Where a song is scrolled to: it stays at the line that is read when the words
// change size, is turned by a screenful as a score is, and read in a list opens
// where it was left.

import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { keepPlace, leftAt } from '../places.ts'
import { turnedBack, turnedOn } from '../turning.ts'

// The lines of the sheet, and what stands between them.
const LINES = '.sections > section > *, .sections > section > details > *'

type Place = { element: Element; top: number }

// All of them, with those of a section that is folded.
function allLinesOf(sheet: HTMLElement): Element[] {
  return [...sheet.querySelectorAll(LINES)]
}

function linesOf(sheet: HTMLElement): Element[] {
  return allLinesOf(sheet).filter((element) => element.checkVisibility())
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
// top of the next. False when there is nothing more to turn to.
export function turnSheet(sheet: HTMLElement, direction: 1 | -1): boolean {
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
  if (top === undefined) return false
  sheet.scrollTop = top
  return true
}

// Keeps the line that is read where it is on the screen. With `keptAs`, the id
// of a song read in a list, the sheet opens at the line it was left at.
export function useSteadyPlace(
  ref: RefObject<HTMLElement | null>,
  keptAs: string | undefined,
): void {
  useLayoutEffect(() => {
    const sheet = ref.current
    const at = keptAs === undefined ? undefined : leftAt(keptAs)
    const line = at === undefined ? undefined : sheet && allLinesOf(sheet)[at]
    if (!sheet || !line?.checkVisibility()) return
    sheet.scrollTop += line.getBoundingClientRect().top - inSight(sheet).top
  }, [ref, keptAs])

  useEffect(() => {
    const sheet = ref.current
    const page = sheet?.querySelector('.page')
    if (!sheet || !page) return
    let place: Place | undefined
    const keep = () => {
      if (keptAs === undefined) return
      const at = place ? allLinesOf(sheet).indexOf(place.element) : -1
      keepPlace(keptAs, at === -1 ? undefined : at)
    }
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
    window.addEventListener('pagehide', keep)
    return () => {
      observer.disconnect()
      sheet.removeEventListener('scroll', note)
      window.removeEventListener('pagehide', keep)
      keep()
    }
  }, [ref, keptAs])
}
