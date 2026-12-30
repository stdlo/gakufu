import { useEffect, useState, type RefObject } from 'react'

// How long after a pinch or a drag the page is taken to be at rest, in
// milliseconds: it is drawn sharp again then, and not at every step.
const AT_REST = 150
// Less than this much larger is not larger: a pinch that is let go rarely ends
// at exactly the page's own size.
const LARGER = 1.02

// What of an element is in sight, in its own CSS pixels, while a pinch has
// made the page larger, and by how much it has.
export type Sight = {
  scale: number
  left: number
  top: number
  right: number
  bottom: number
}

export function useSight(
  element: RefObject<HTMLElement | null>,
): Sight | undefined {
  const [sight, setSight] = useState<Sight>()
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    let timer = 0
    const look = () => {
      const box = element.current?.getBoundingClientRect()
      if (!box || view.scale < LARGER) return setSight(undefined)
      const left = view.offsetLeft - box.left
      const top = view.offsetTop - box.top
      setSight({
        scale: view.scale,
        left,
        top,
        right: left + view.width,
        bottom: top + view.height,
      })
    }
    const wait = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(look, AT_REST)
    }
    view.addEventListener('resize', wait)
    view.addEventListener('scroll', wait)
    return () => {
      window.clearTimeout(timer)
      view.removeEventListener('resize', wait)
      view.removeEventListener('scroll', wait)
    }
  }, [element])
  return sight
}
