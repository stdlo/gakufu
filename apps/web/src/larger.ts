import { scaleOf } from '@gakufu/render/scale'
import { onPinch } from './pinching.ts'

// How many times its own size something is made at the most.
const MOST = 5
// Less than this much larger is not larger: a pinch that is let go rarely ends
// at exactly the size it started from.
const LARGER = 1.02

// How far one wheel event turns at the most, in pixels, and how many pixels
// a line is: a mouse's wheel sends a hundred pixels or three lines at once,
// where a pinch on a trackpad sends a few.
const NOTCH = 24
const LINE = 16

function turned({ deltaY, deltaMode }: WheelEvent): number {
  const pixels =
    deltaMode === WheelEvent.DOM_DELTA_PIXEL ? deltaY : deltaY * LINE
  return Math.max(-NOTCH, Math.min(NOTCH, pixels))
}

// Lets a pinch make what is in a box larger, and move it, with nothing
// round the box any larger: two fingers on the screen, two on a trackpad,
// and Ctrl with the wheel, which stands for a pinch where there is a mouse. The box says how much larger its content is, as
// `scaleOf` reads it, and `touch.css` draws it so. `isRefused` says of a touch
// that it is no pinch. Stops when the function it returns is called.
export function enlargeByPinch(
  box: HTMLElement,
  isRefused?: (event: TouchEvent) => boolean,
): () => void {
  // As the fingers came down: how far apart they were, how large the content
  // was, and what of it, in its own pixels, was between them.
  let from = { apart: 1, scale: 1, x: 0, y: 0 }

  // Where the content's corner is on the screen.
  function corner(): { left: number; top: number } {
    return (box.firstElementChild ?? box).getBoundingClientRect()
  }

  function setScale(scale: number): void {
    if (scale > 1) {
      box.dataset.larger = `${scale}`
      box.style.setProperty('--larger', `${scale}`)
    } else {
      delete box.dataset.larger
      box.style.removeProperty('--larger')
    }
  }

  // A browser reports a pinch on a trackpad as the wheel with Ctrl held.
  // What is under the pointer stays there.
  function onWheel(event: WheelEvent): void {
    if (!event.ctrlKey) return
    event.preventDefault()
    const before = scaleOf(box)
    const from = corner()
    const x = (event.clientX - from.left) / before
    const y = (event.clientY - from.top) / before
    const wanted = before * Math.exp(-turned(event) / 100)
    const scale = Math.min(MOST, Math.max(1, wanted))
    setScale(scale)
    const { left, top } = corner()
    box.scrollLeft += left + x * scale - event.clientX
    box.scrollTop += top + y * scale - event.clientY
  }
  box.addEventListener('wheel', onWheel, { passive: false })

  const stopFingers = onPinch(
    box,
    {
      begin({ x, y, apart }) {
        const { left, top } = corner()
        const scale = scaleOf(box)
        from = { apart, scale, x: (x - left) / scale, y: (y - top) / scale }
        box.toggleAttribute('data-pinching', true)
      },
      // What was between the fingers stays there.
      follow({ x, y, apart }) {
        const wanted = (from.scale * apart) / from.apart
        const scale = Math.min(MOST, Math.max(1, wanted))
        setScale(scale)
        const { left, top } = corner()
        box.scrollLeft += left + from.x * scale - x
        box.scrollTop += top + from.y * scale - y
      },
      end() {
        box.toggleAttribute('data-pinching', false)
        if (scaleOf(box) < LARGER) setScale(1)
      },
    },
    isRefused,
  )
  return () => {
    stopFingers()
    box.removeEventListener('wheel', onWheel)
  }
}
