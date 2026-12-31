// The library pulled down past its top by a finger, which brings the app up to
// date once it is pulled far enough and let go. The list follows the finger
// under the row that stays, and a sign shows between them.

import { refresh, wait, type Refreshed } from './refreshing.ts'

// How a pull goes: the list is pulled, and far enough that letting go does it;
// it is held a little down while that is done, and while how it ended is said;
// and it goes back.
export type Pull =
  | { at: 'pulled' | 'far' | 'busy' | 'back' }
  | { at: 'told'; refreshed: Refreshed }

// How far down the list is, in CSS pixels, where letting go does it, which the
// stylesheet closes the ring of the sign by, and where it is held meanwhile.
const FAR = 56
const HELD = 44
// The list never gets further than this, however far the finger does, and
// starts out at this much of the finger's own way.
const FURTHEST = 160
const FOLLOWS = 0.7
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

// How far down the list is for a finger that has gone so far: less and less
// further, as something that is held does.
export function pulledBy(finger: number): number {
  return FURTHEST * (1 - 1 / ((Math.max(0, finger) * FOLLOWS) / FURTHEST + 1))
}

// Whether a finger that comes down there pulls the list: not on the row at the
// top, nor in a field, nor while something is open over the list.
function isOnList(library: HTMLElement, target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    (library.contains(target) || target.contains(library)) &&
    target.closest('header, input') === null &&
    document.querySelector(':popover-open, [role=menu]') === null
  )
}

// Watches for pulls and tells how each goes, and nothing once it is over. How
// far down the list is goes straight to the stylesheet, as it changes with
// every move. It returns the function that ends the watch.
export function watchPulls(
  library: HTMLElement,
  tell: (pull: Pull | undefined) => void,
): () => void {
  const watching = new AbortController()
  const { signal } = watching
  let at: Pull['at'] | undefined
  // Where the finger came down that may pull the list, or does.
  let from: { x: number; y: number } | undefined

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
    if (from && at) void goBack()
    const mayPull =
      touch !== undefined &&
      touches.length === 1 &&
      at === undefined &&
      document.body.scrollTop <= 0 &&
      isOnList(library, target)
    from = mayPull ? { x: touch.clientX, y: touch.clientY } : undefined
  }

  function onMove(event: TouchEvent): void {
    const [touch] = event.touches
    if (!from || !touch) return
    const down = touch.clientY - from.y
    const across = Math.abs(touch.clientX - from.x)
    if (at === undefined) {
      if (Math.max(Math.abs(down), across) < KNOWN_AFTER) return
      if (down <= across || !event.cancelable) {
        from = undefined
        return
      }
    }
    event.preventDefault()
    const pulled = pulledBy(down - KNOWN_AFTER)
    go({ at: pulled < FAR ? 'pulled' : 'far' }, pulled)
  }

  function onUp({ type }: TouchEvent): void {
    if (!from) return
    from = undefined
    if (at === 'far' && type === 'touchend') void bringUpToDate()
    else if (at) void goBack()
  }

  const { body } = document
  body.addEventListener('touchstart', onDown, { passive: true, signal })
  body.addEventListener('touchmove', onMove, { passive: false, signal })
  body.addEventListener('touchend', onUp, { signal })
  body.addEventListener('touchcancel', onUp, { signal })
  return () => {
    watching.abort()
    library.style.removeProperty('--pulled')
  }
}
