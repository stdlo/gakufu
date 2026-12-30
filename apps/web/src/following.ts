// Keeping what sounds in sight while a score or a song plays. The page moves once for
// a line that is not whole on the screen, at once and not in steps, and goes
// nowhere sideways: a player's eye is on the music, which then stays still
// under it until the next move. A person who scrolls has the page to
// themselves, until what sounds is on the screen again.

import type { Line } from '@gakufu/render'
import { AT_REST, watchHand } from './hand.ts'

// A browser rounds where it scrolls to, so a line may stand a little off the
// edge it was put at.
const NEAR = 2

// The page, with every height counted down the score's own lines.
type Page = {
  scroller: HTMLElement
  // Where the part of the page that nothing covers starts and ends.
  screen: () => { top: number; bottom: number }
  // Finds a line by the number of anything in it that sounds, counted through
  // the page: a measure of a score, or a chord of a song.
  lineWith: (sounding: number) => Line | undefined
  // Brings a height to the top of the screen.
  showFrom: (top: number) => void
}

export type Follower = {
  // Called each frame with the number of what sounds.
  follow: (sounding: number) => void
  // Called each frame with the mark on what sounds, once it is placed.
  followZoomed: (mark: HTMLElement) => void
  // Has the line that sounds looked for again, since the page was laid out
  // anew or has another size.
  lookAgain: () => void
  stop: () => void
}

export function startFollowing(page: Page): Follower {
  const { scroller, screen, lineWith, showFrom } = page
  const listening = new AbortController()
  const { signal } = listening
  const hand = watchHand(scroller, signal)
  // When the part that is zoomed into was last moved from here.
  let pannedAt = -Infinity
  // The first number in the line that sounded when the page was last looked
  // at.
  let followed: number | undefined
  let isStale = true
  let wasHeld = false
  // Whether a person has scrolled what sounds off the screen.
  let isLeft = false
  // Whether the part of the page that is zoomed into goes with what sounds:
  // from when that is in it, until a person moves it off.
  let isZoomFollowed = false

  window.visualViewport?.addEventListener(
    'scroll',
    () => {
      if (performance.now() - pannedAt > AT_REST) hand.moves()
    },
    { signal },
  )

  const isPartlySeen = (line: Line): boolean => {
    const { top, bottom } = screen()
    return line.bottom > top && line.top < bottom
  }

  const isWhole = (line: Line): boolean => {
    const { top, bottom } = screen()
    return line.top >= top - NEAR && line.bottom <= bottom + NEAR
  }

  return {
    follow(sounding) {
      const isHeldNow = hand.isOnPage()
      // `score.css` and `song.css` have what this does to the scroll bar.
      scroller.toggleAttribute('data-follows', !isHeldNow)
      if (isHeldNow) {
        wasHeld = true
        return
      }
      const line = lineWith(sounding)
      if (!line) return
      const isSame = line.first === followed && !isStale
      if (isSame && !wasHeld) return
      if (wasHeld && !isStale) {
        const before = followed === undefined ? undefined : lineWith(followed)
        isLeft = ![before, line].some((one) => one && isPartlySeen(one))
      }
      followed = line.first
      isStale = false
      wasHeld = false
      // The sound that comes onto the screen again has the page go on with it,
      // but not back to the start of a line that a person scrolled past.
      const isBack = isLeft && isPartlySeen(line)
      if (isBack) isLeft = false
      const isPassed = isBack && line.top < screen().top
      if (isSame || isLeft || isPassed || isWhole(line)) return
      showFrom(line.top)
      hand.notesOwnMove()
    },

    // Two fingers zoom into a part of the page, which nothing but this moves
    // along the line. It goes on by a whole step once what sounds has left it.
    followZoomed(mark) {
      const { visualViewport: zoomed } = window
      if (!zoomed || zoomed.scale <= 1) return
      const { left, top, bottom } = mark.getBoundingClientRect()
      const isInWindow =
        left >= zoomed.offsetLeft &&
        left <= zoomed.offsetLeft + zoomed.width &&
        bottom > zoomed.offsetTop &&
        top < zoomed.offsetTop + zoomed.height
      if (isInWindow) isZoomFollowed = true
      else if (hand.isOnPage()) isZoomFollowed = false
      else if (isZoomFollowed) {
        pannedAt = performance.now()
        mark.scrollIntoView({ block: 'nearest', inline: 'start' })
      }
    },

    lookAgain() {
      isStale = true
    },

    stop() {
      listening.abort()
      scroller.removeAttribute('data-follows')
    },
  }
}
