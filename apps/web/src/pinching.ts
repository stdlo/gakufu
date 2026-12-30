// Two fingers on a box, drawn apart or together. A browser's own zoom takes the
// whole page, and Safari zooms however a page's viewport forbids it. What it
// does obey is `touch-action`, which `styles.css` leaves the zoom out of, so
// the app answers the pinch itself.

// The middle between the two fingers, and how far apart they are.
export type Fingers = { x: number; y: number; apart: number }

function fingersAt([one, other]: [Touch, Touch]): Fingers {
  return {
    x: (one.clientX + other.clientX) / 2,
    y: (one.clientY + other.clientY) / 2,
    apart: Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY),
  }
}

// Calls `begin` as two fingers are on a box, `follow` as they move, and `end`
// as one is lifted. `isRefused` says of a touch that it is no pinch. Stops when
// the function it returns is called.
export function onPinch(
  box: HTMLElement,
  pinch: {
    begin: (fingers: Fingers) => void
    follow: (fingers: Fingers) => void
    end?: () => void
  },
  isRefused: (event: TouchEvent) => boolean = () => false,
): () => void {
  let isPinching = false
  const watching = new AbortController()

  // The first two fingers on the box. One may rest on a bar meanwhile.
  function fingersOn({ touches }: TouchEvent): Fingers | undefined {
    const [one, other] = [...touches].filter(
      ({ target }) => target instanceof Node && box.contains(target),
    )
    return one && other && fingersAt([one, other])
  }

  // Safari decides as the first finger comes down whether a page may still
  // refuse what the fingers do, by the listeners there are then, so both of
  // these listen all the time.
  const refusing = { passive: false, signal: watching.signal }
  box.addEventListener(
    'touchstart',
    (event) => {
      const fingers = fingersOn(event)
      if (!fingers || isRefused(event)) return
      event.preventDefault()
      isPinching = true
      pinch.begin(fingers)
    },
    refusing,
  )
  box.addEventListener(
    'touchmove',
    (event) => {
      const fingers = fingersOn(event)
      if (!fingers || !isPinching) return
      if (event.cancelable) event.preventDefault()
      pinch.follow(fingers)
    },
    refusing,
  )
  for (const kind of ['touchend', 'touchcancel'] as const) {
    box.addEventListener(
      kind,
      () => {
        if (isPinching) pinch.end?.()
        isPinching = false
      },
      { signal: watching.signal },
    )
  }
  return () => watching.abort()
}
