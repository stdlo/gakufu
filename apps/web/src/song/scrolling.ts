// A song's sheet that scrolls by itself, at the speed that has all of it read
// in the time the song takes. A finger or the wheel moves it, and it goes on
// from there.

import { watchHand } from '../hand.ts'
import { heightAt, inSight } from './useSheet.ts'

// A frame that comes later than this, in seconds, as after another tab was
// looked at, moves the page no further.
const LONGEST_FRAME = 0.1

// The song's own lines, from the first to the last.
function linesOf(sheet: HTMLElement): { height: number; bottom: number } {
  const first = sheet.querySelector('.sections > section')
  const last = sheet.querySelector('.sections > section:last-child')
  const top = first?.getBoundingClientRect().top ?? 0
  const bottom = last?.getBoundingClientRect().bottom ?? 0
  return { height: bottom - top, bottom: heightAt(sheet, bottom) }
}

// How far a sheet can scroll until its last line is in sight.
export function leftToScroll(sheet: HTMLElement): number {
  const { top, height } = inSight(sheet)
  return linesOf(sheet).bottom - heightAt(sheet, top + height)
}

// Scrolls a sheet until its last line is in sight or it is stopped, which the
// returned function does.
export function startScrolling(
  sheet: HTMLElement,
  on: {
    // How many seconds the whole song takes, as it is now.
    seconds: () => number
    // Whether it stands still for now, as while it is counted in.
    isWaiting: () => boolean
    onEnd: () => void
  },
): () => void {
  const listening = new AbortController()
  const { signal } = listening
  const hand = watchHand(sheet, signal)
  sheet.addEventListener('wheel', hand.moves, { passive: true, signal })
  // Where the page is, which a browser may round.
  let place = sheet.scrollTop
  let before = performance.now()
  let frame = requestAnimationFrame(function scroll(now) {
    frame = requestAnimationFrame(scroll)
    const passed = Math.min((now - before) / 1000, LONGEST_FRAME)
    before = now
    if (hand.isOnPage() || on.isWaiting()) {
      place = sheet.scrollTop
      return
    }
    const left = leftToScroll(sheet)
    if (left <= 1) {
      stop()
      on.onEnd()
      return
    }
    const step = (passed * linesOf(sheet).height) / on.seconds()
    place += Math.min(step, left)
    sheet.scrollTop = place
    hand.notesOwnMove()
  })
  function stop() {
    cancelAnimationFrame(frame)
    listening.abort()
  }
  return stop
}
