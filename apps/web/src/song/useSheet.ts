// Where a song is scrolled to: it stays at the line that is read when the words
// change size, is turned by a screenful as a score is, and opens where it was
// left.

import type { ChordPlace } from '@gakufu/song'
import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { keepPlace, leftAt } from '../places.ts'
import { lastScreen, turnedBack, turnedOn, type Line } from '../turning.ts'

// The lines of the sheet, what stands between them, and what stands under them.
const LINES =
  '.sections > section > *, .sections > section > details > *, .of-sheet > *'

// The id of the button of a chord, by the section it is drawn in, which for one
// that is only named again is not the one it is written in.
export function chordId(
  drawnIn: number,
  { line, chord }: Pick<ChordPlace, 'line' | 'chord'>,
): string {
  return `chord-${drawnIn}-${line}-${chord}`
}

type Place = { element: Element; top: number }

// All of them, with those of a section that is folded.
function allLinesOf(sheet: HTMLElement): Element[] {
  return [...sheet.querySelectorAll(LINES)]
}

function linesOf(sheet: HTMLElement): Element[] {
  return allLinesOf(sheet).filter((element) => element.checkVisibility())
}

// What lies over the sheet at its top and at its foot: with a mouse its own rows,
// and for a finger the round buttons, the bar, and what goes on over that.
const OVER = '.song-head, .bar.top[data-bare]'
const UNDER = '.song-foot, .going, .foot .cells'

// The part of the sheet that none of that lies over, in the window's pixels.
export function inSight(sheet: HTMLElement): { top: number; height: number } {
  const within = sheet.closest('.editor') ?? sheet
  const boxesOf = (selector: string) =>
    [...within.querySelectorAll(selector)]
      .filter((bar) => bar.checkVisibility({ visibilityProperty: true }))
      .map((bar) => bar.getBoundingClientRect())
  const own = sheet.getBoundingClientRect()
  const top = Math.max(own.top, ...boxesOf(OVER).map(({ bottom }) => bottom))
  const end = Math.min(own.bottom, ...boxesOf(UNDER).map(({ top }) => top))
  return { top, height: end - top }
}

// How far down the sheet a height of the window is, wherever it is scrolled to.
export function heightAt(sheet: HTMLElement, inWindow: number): number {
  return inWindow - sheet.getBoundingClientRect().top + sheet.scrollTop
}

// The line that is read: the first in sight, or none at the sheet's start, where
// a song is seen from its title on.
function lineRead(sheet: HTMLElement): Place | undefined {
  if (sheet.scrollTop <= 0) return undefined
  const { top } = inSight(sheet)
  const element = allLinesOf(sheet).find(
    (line) =>
      line.checkVisibility() && line.getBoundingClientRect().bottom > top,
  )
  return element && { element, top: element.getBoundingClientRect().top }
}

function putBack(sheet: HTMLElement, { element, top }: Place): void {
  sheet.scrollTop += element.getBoundingClientRect().top - top
}

// Opens the sections that are only named again, which are read out as the song
// goes on by itself.
export function openRepeats(sheet: HTMLElement): void {
  const read = lineRead(sheet)
  for (const folded of sheet.querySelectorAll('details')) folded.open = true
  if (read) putBack(sheet, read)
}

// Its lines as a turn of the page goes by them, how high a screen of them is,
// and where they end.
function screensOf(sheet: HTMLElement): {
  lines: Line[]
  height: number
  end: number
} {
  const { top: seenFrom, height } = inSight(sheet)
  const from = seenFrom - sheet.scrollTop
  const lines = linesOf(sheet).map((element) => {
    const { top, bottom } = element.getBoundingClientRect()
    return { top: top - from, bottom: bottom - from }
  })
  return { lines, height, end: lines.at(-1)?.bottom ?? 0 }
}

// Turns a sheet by a screenful, so that the last line that was read is at the
// top of the next. False when there is nothing more to turn to.
export function turnSheet(sheet: HTMLElement, direction: 1 | -1): boolean {
  const { lines, height, end } = screensOf(sheet)
  const top =
    direction === 1
      ? turnedOn(lines, sheet.scrollTop, height, end)
      : turnedBack(lines, sheet.scrollTop, height)
  if (top === undefined) return false
  sheet.scrollTop = top
  return true
}

// Keeps the line that is read where it is on the screen. With `keptAs`, the id
// of a song of the library, the sheet opens at the line it was left at.
export function useSteadyPlace(
  ref: RefObject<HTMLElement | null>,
  keptAs: string | undefined,
): void {
  useLayoutEffect(() => {
    const sheet = ref.current
    const at = keptAs === undefined ? undefined : leftAt(keptAs)
    if (!sheet || at === undefined) return
    if (at === 'end') {
      const { lines, height, end } = screensOf(sheet)
      sheet.scrollTop = lastScreen(lines, height, end)
      return
    }
    const line = allLinesOf(sheet)[at]
    if (!line?.checkVisibility()) return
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
      // The observer may see the sheet taken away before its place is kept.
      if (!sheet.isConnected) return
      place = lineRead(sheet)
    }
    const observer = new ResizeObserver(() => {
      if (place?.element.isConnected) putBack(sheet, place)
      else note()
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
