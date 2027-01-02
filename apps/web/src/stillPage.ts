// Keeps the page still under a finger that does something else than scroll.
// `touch-action` can't, since a browser reads it as the finger comes down and
// whether the finger scrolls is known later, so each of its moves is refused.

// Whether what a finger is doing is under way, for which a second finger ends
// it and makes nothing larger.
let isUnderWay = false
// Whether that finger has been lifted, and only its click is still to be
// refused.
let isLifted = false
let watching: AbortController | undefined

// Refuses the moves of the finger that has just come down on something, until
// every finger is off the screen or `letPageMove` is called.
export function keepPageStill(under: EventTarget): void {
  letPageMove()
  watching = new AbortController()
  const { signal } = watching
  // What is under the finger may be drawn anew meanwhile. A browser goes on
  // telling the old one of the finger, and then nothing above it hears.
  for (const target of [under, document]) {
    target.addEventListener('touchmove', refuse, { passive: false, signal })
    for (const kind of ['touchend', 'touchcancel']) {
      target.addEventListener(kind, stopAtLast, { passive: false, signal })
    }
  }
}

function refuse(event: Event): void {
  if (event.cancelable) event.preventDefault()
}

// A finger that did something is lifted without a click, which would press what
// lies there now.
function stopAtLast(event: Event): void {
  if (isUnderWay) refuse(event)
  if (event instanceof TouchEvent && event.touches.length === 0) letPageMove()
}

export function letPageMove(): void {
  watching?.abort()
  watching = undefined
  isUnderWay = false
}

// Says that the finger the page is kept still for has begun what it does.
export function takeFinger(): void {
  isUnderWay = true
  isLifted = false
}

// Says that it has been lifted, so that the page may be moved to what it
// changes as it goes.
export function liftFinger(): void {
  isLifted = true
}

export function isFingerTaken(): boolean {
  return isUnderWay && !isLifted
}
