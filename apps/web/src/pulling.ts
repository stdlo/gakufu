// The library's list under a finger, which gives at both its ends as a list of
// the system's does, however short it is: drawn past its top or its foot it
// goes with the finger, less and less far, and comes back once that is lifted.
// Pulled down far enough past its top and let go, it brings the app up to date,
// and a sign between the row that stays and the list says so.

import { refresh, wait, type Refreshed } from './refreshing.ts'

// How a pull goes: the list is pulled down past its top, and far enough that
// letting go does it; it is held a little down while that is done, and while how
// it ended is said; and it goes back. `given` is the list drawn past an end
// where nothing is asked: its foot, or its top where there is nothing to bring
// up to date.
export type Pull =
  | { at: 'pulled' | 'far' | 'busy' | 'back' | 'given' }
  | { at: 'told'; refreshed: Refreshed }

// How far down the list is, in CSS pixels, where letting go does it, which the
// stylesheet closes the ring of the sign by, and where it is held meanwhile.
const FAR = 56
const HELD = 44
// How much of the finger's way the list goes at first, as a list of iOS does.
const FOLLOWS = 0.55
// How far a finger goes before its way is known. Safari starts to scroll at
// about ten pixels, and from then on no longer leaves the finger to the page.
const KNOWN_AFTER = 4

// How long the sign shows that it works, at the least, so that it can be seen,
// how long how it ended is said, and how long the list takes to go back, as the
// stylesheet has it: all in milliseconds.
const BUSY_FOR = 400
const WELL_FOR = 1400
const PROBLEM_FOR = 4000
const BACK_FOR = 180

// How far past its end a list is for a finger that has gone so far: less and
// less further, and never as far as the list is high.
export function givenBy(finger: number, height: number): number {
  const gone = Math.max(0, finger) * FOLLOWS
  return height > 0 ? height * (1 - 1 / (gone / height + 1)) : 0
}

// Whether a finger that comes down there moves the list: not on the row at the
// top, nor in a field, nor while something is open over the list.
function isOnList(library: HTMLElement, target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    (library.contains(target) || target.contains(library)) &&
    target.closest('header, input') === null &&
    document.querySelector(':popover-open, [role=menu]') === null
  )
}

// A finger on the list: where it came down, and from then on where it was
// last, and whether it is known yet which way it goes.
type Start = { x: number; y: number; isKnown: boolean }

// The end of the list a finger draws it past, and where the finger was as the
// list came to that end, from which it gives.
type Giving = { end: 'top' | 'foot'; y: number }

function endAt(end: Giving['end'] | undefined, y: number): Giving | undefined {
  return end && { end, y }
}

// Watches the list under a finger and tells how each pull goes, and nothing
// once it is over. How far past its end the list is goes straight to the
// stylesheet, as it changes with every move. `canRefresh` says whether a pull
// far enough past the top asks for anything. It returns the function that ends
// the watch.
export function watchPulls(
  library: HTMLElement,
  canRefresh: boolean,
  tell: (pull: Pull | undefined) => void,
): () => void {
  const watching = new AbortController()
  const { signal } = watching
  const { body } = document
  let at: Pull['at'] | undefined
  // The finger that may move the list, and the end it has drawn the list past.
  let from: Start | undefined
  let giving: Giving | undefined

  function go(pull: Pull | undefined, down: number): void {
    if (signal.aborted) return
    library.style.setProperty('--pulled', `${down}`)
    if (pull?.at === at) return
    at = pull?.at
    tell(pull)
  }

  async function goBack(): Promise<void> {
    go({ at: 'back' }, 0)
    await wait(BACK_FOR)
    go(undefined, 0)
  }

  async function bringUpToDate(): Promise<void> {
    go({ at: 'busy' }, HELD)
    const [refreshed] = await Promise.all([refresh(), wait(BUSY_FOR)])
    go({ at: 'told', refreshed }, HELD)
    await wait(refreshed.isWell ? WELL_FOR : PROBLEM_FOR)
    await goBack()
  }

  // A second finger ends a pull, and does nothing else.
  function onDown({ touches, target }: TouchEvent): void {
    const [touch] = touches
    if (giving) void goBack()
    giving = undefined
    const mayMove =
      touch !== undefined &&
      touches.length === 1 &&
      at === undefined &&
      isOnList(library, target)
    from = mayMove
      ? { x: touch.clientX, y: touch.clientY, isKnown: false }
      : undefined
  }

  // The end of the list a finger that goes this way draws it past, if the list
  // is at that end.
  function endPast(down: number): Giving['end'] | undefined {
    const { scrollTop, scrollHeight, clientHeight } = body
    if (down > 0 && scrollTop <= 0) return 'top'
    if (down < 0 && scrollTop >= scrollHeight - clientHeight - 1) return 'foot'
    return undefined
  }

  // Whether a finger's way is the list's: up or down, once it is known.
  function isAlongList(start: Start, touch: Touch): boolean | undefined {
    if (start.isKnown) return true
    const down = Math.abs(touch.clientY - start.y)
    const across = Math.abs(touch.clientX - start.x)
    if (Math.max(down, across) < KNOWN_AFTER) return undefined
    start.isKnown = true
    return down > across
  }

  function onMove(event: TouchEvent): void {
    const [touch] = event.touches
    if (!from || !touch) return
    const isAlong = isAlongList(from, touch)
    if (isAlong === undefined) return
    if (!isAlong) {
      from = undefined
      return
    }
    const { clientY: y } = touch
    // The list gives from where the finger is as it comes to its end, whether
    // the finger began there or has scrolled it there, so that nothing jumps.
    giving ??= endAt(endPast(y - from.y), y)
    from.y = y
    if (!giving) return
    if (event.cancelable) event.preventDefault()
    const way = giving.end === 'top' ? 1 : -1
    const past = (y - giving.y) * way
    if (past < 0) {
      // Back where the list came to its end, it scrolls again.
      giving = undefined
      go(undefined, 0)
      return
    }
    const given = givenBy(past, body.clientHeight)
    if (giving.end === 'foot' || !canRefresh) go({ at: 'given' }, given * way)
    else go({ at: given < FAR ? 'pulled' : 'far' }, given)
  }

  function onUp({ type }: TouchEvent): void {
    if (!from) return
    from = undefined
    if (!giving) return
    giving = undefined
    if (at === 'far' && type === 'touchend') void bringUpToDate()
    else if (at) void goBack()
  }

  // A browser holds a scroll back until a listener that may refuse a finger's
  // moves has heard of them, and it decides that by the listeners there are
  // as the finger comes down. Only a list drawn past an end is kept from
  // scrolling, so the moves can be refused only while the list is at an end.
  // Anywhere else they are followed and nothing is refused: a list that comes
  // to its end under the finger still gives from there.
  let moves: AbortController | undefined
  let mayRefuse: boolean | undefined
  function followMoves(): void {
    const isAtEnd = endPast(1) !== undefined || endPast(-1) !== undefined
    if (isAtEnd === mayRefuse) return
    mayRefuse = isAtEnd
    moves?.abort()
    moves = new AbortController()
    body.addEventListener('touchmove', onMove, {
      passive: !isAtEnd,
      signal: moves.signal,
    })
  }

  function onLifted(event: TouchEvent): void {
    onUp(event)
    followMoves()
  }

  followMoves()
  body.addEventListener('touchstart', onDown, { passive: true, signal })
  body.addEventListener('touchend', onLifted, { signal })
  body.addEventListener('touchcancel', onLifted, { signal })
  body.addEventListener('scroll', followMoves, { passive: true, signal })
  window.addEventListener('resize', followMoves, { signal })
  return () => {
    watching.abort()
    moves?.abort()
    library.style.removeProperty('--pulled')
  }
}
