// Whether a person is moving a page that also moves by itself. Whoever has a
// finger on it or scrolls it has it to themselves.

// How long nothing has scrolled for once a person's scroll has come to rest,
// in milliseconds: what a finger threw reports each frame it moves in, and a
// slow phone draws few of them.
export const AT_REST = 150

export type Hand = {
  isOnPage: () => boolean
  // Tells of a move that a person makes and the scroller does not report.
  moves: () => void
  // Tells that the page was scrolled from here just now, and not by a person.
  notesOwnMove: () => void
}

// Watches a scroller until the signal is aborted.
export function watchHand(scroller: HTMLElement, signal: AbortSignal): Hand {
  // What a finger that is on the page came down on.
  let touched: Node | undefined
  let movedAt = -Infinity
  // Where the last move made here left the page.
  let leftAt: number | undefined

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
  const moves = () => {
    movedAt = performance.now()
  }
  scroller.addEventListener(
    'scroll',
    () => {
      if (scroller.scrollTop !== leftAt) moves()
    },
    { signal },
  )

  return {
    // A finger whose note was drawn anew under it is never said to be lifted.
    isOnPage: () =>
      touched?.isConnected === true || performance.now() - movedAt < AT_REST,
    moves,
    notesOwnMove() {
      leftAt = scroller.scrollTop
    },
  }
}
