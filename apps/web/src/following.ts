// Keeping what sounds in sight while the score plays. The page moves once for
// a line that is not whole on the screen, at once and not in steps, and goes
// nowhere sideways: a player's eye is on the music, which then stays still
// under it until the next move. A person who scrolls has the page to
// themselves, until what sounds is on the screen again.

import type { Line } from '@gakufu/render'
import { scaleOf } from '@gakufu/render/scale'

// How long nothing has scrolled for once a person's scroll has come to rest,
// in milliseconds: what a finger threw reports each frame it moves in, and a
// slow phone draws few of them.
const AT_REST = 150

// A browser rounds where it scrolls to, so a line may stand a little off the
// edge it was put at.
const NEAR = 2

// The page, with every height counted down the score's own lines.
type Page = {
  scroller: HTMLElement
  // Where the part of the page that nothing covers starts and ends.
  screen: () => { top: number; bottom: number }
  lineWith: (measure: number) => Line | undefined
  // Brings a height to the top of the screen.
  showFrom: (top: number) => void
}

export type Follower = {
  // Called each frame with the measure that sounds.
  follow: (measure: number) => void
  // Called each frame with the mark on what sounds, once it is placed.
  followZoomed: (mark: HTMLElement) => void
  // Has the line that sounds looked for again, since the page was laid out
  // anew or has another size.
  lookAgain: () => void
  stop: () => void
}

// The part of the window that shows what two fingers zoomed into: the page alone
// where they are on the screen, and all of the app where they are on a
// computer's trackpad, which is the browser's own zoom.
function zoomedInto(scroller: HTMLElement): DOMRect | undefined {
  const { visualViewport: zoomed } = window
  if (zoomed && zoomed.scale > 1) {
    const { offsetLeft, offsetTop, width, height } = zoomed
    return new DOMRect(offsetLeft, offsetTop, width, height)
  }
  return scaleOf(scroller) > 1 ? scroller.getBoundingClientRect() : undefined
}

export function startFollowing(page: Page): Follower {
  const { scroller, screen, lineWith, showFrom } = page
  const listening = new AbortController()
  const { signal } = listening
  // What a finger that is on the page came down on.
  let touched: Node | undefined
  let scrolledAt = -Infinity
  // Where the last move made here left the page, and when the part that is
  // zoomed into was last moved.
  let movedTo: number | undefined
  let pannedAt = -Infinity
  // The first measure of the line that sounded when the page was last looked
  // at.
  let followed: number | undefined
  let isStale = true
  let wasHeld = false
  // Whether a person has scrolled what sounds off the screen.
  let isLeft = false
  // Whether the part of the page that is zoomed into goes with what sounds:
  // from when that is in it, until a person moves it off.
  let isZoomFollowed = false

  // The touches are all those on the screen, also a thumb on a bar beside the
  // page, whose lifting is not told here.
  const touch = ({ touches }: TouchEvent) => {
    touched = Array.from(touches, ({ target }) => target)
      .filter((target) => target instanceof Node)
      .find((target) => scroller.contains(target))
  }
  for (const kind of ['touchstart', 'touchend', 'touchcancel'] as const) {
    scroller.addEventListener(kind, touch, { passive: true, signal })
  }
  scroller.addEventListener(
    'scroll',
    () => {
      if (scroller.scrollTop !== movedTo) scrolledAt = performance.now()
    },
    { signal },
  )
  window.visualViewport?.addEventListener(
    'scroll',
    () => {
      const now = performance.now()
      if (now - pannedAt > AT_REST) scrolledAt = now
    },
    { signal },
  )

  // Whether a person is scrolling. A finger whose note was drawn anew under
  // it is never said to be lifted.
  const isHeld = (): boolean =>
    touched?.isConnected === true || performance.now() - scrolledAt < AT_REST

  const isPartlySeen = (line: Line): boolean => {
    const { top, bottom } = screen()
    return line.bottom > top && line.top < bottom
  }

  const isWhole = (line: Line): boolean => {
    const { top, bottom } = screen()
    return line.top >= top - NEAR && line.bottom <= bottom + NEAR
  }

  return {
    follow(measure) {
      const isHeldNow = isHeld()
      // `score.css` has what this does to the scroll bar.
      scroller.toggleAttribute('data-follows', !isHeldNow)
      if (isHeldNow) {
        wasHeld = true
        return
      }
      const line = lineWith(measure)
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
      movedTo = scroller.scrollTop
    },

    // Two fingers zoom into a part of the page, which nothing but this moves
    // along the line. It goes on by a whole step once what sounds has left it.
    followZoomed(mark) {
      const seen = zoomedInto(scroller)
      if (!seen) return
      const { left, top, bottom } = mark.getBoundingClientRect()
      const isInWindow =
        left >= seen.left &&
        left <= seen.right &&
        bottom > seen.top &&
        top < seen.bottom
      if (isInWindow) isZoomFollowed = true
      else if (isHeld()) isZoomFollowed = false
      else if (isZoomFollowed) {
        pannedAt = performance.now()
        mark.scrollIntoView({ block: 'nearest', inline: 'start' })
        movedTo = scroller.scrollTop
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
