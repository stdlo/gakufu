import { scaleOf } from '@gakufu/render/scale'
import { useEffect, useState, type RefObject } from 'react'

// How long after a pinch or a drag the page is taken to be at rest, in
// milliseconds: it is drawn sharp again then, and not at every step.
const AT_REST = 150
// Less than this much larger is not larger: a pinch that is let go rarely ends
// at exactly the page's own size.
const LARGER = 1.02

// A part of something, in its own CSS pixels, that is in sight while it is made
// larger, and by how much it is.
export type Sight = {
  scale: number
  left: number
  top: number
  right: number
  bottom: number
}

export type Sights = {
  // What of the pages is in sight.
  sight: Sight | undefined
  // What of the element they are on, where the browser has zoomed the whole
  // page, as it does for two fingers on a computer's trackpad.
  zoomed: Sight | undefined
}

const WHOLE: Sights = { sight: undefined, zoomed: undefined }

export function useSight(element: RefObject<HTMLElement | null>): Sights {
  const [sights, setSights] = useState(WHOLE)
  useEffect(() => {
    const view = window.visualViewport
    const pages = element.current
    if (!view || !pages) return
    let timer = 0
    const look = () => {
      const box = pages.getBoundingClientRect()
      const scale = scaleOf(pages)
      const isZoomed = view.scale >= LARGER
      if (!isZoomed && scale === 1) return setSights(WHOLE)
      const left = view.offsetLeft - box.left
      const top = view.offsetTop - box.top
      const right = left + view.width
      const bottom = top + view.height
      const { scrollLeft, scrollTop } = pages
      setSights({
        sight: {
          scale: view.scale * scale,
          left: (left + scrollLeft) / scale,
          top: (top + scrollTop) / scale,
          right: (right + scrollLeft) / scale,
          bottom: (bottom + scrollTop) / scale,
        },
        zoomed: isZoomed
          ? { scale: view.scale, left, top, right, bottom }
          : undefined,
      })
    }
    const wait = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(look, AT_REST)
    }
    const watching = new AbortController()
    const { signal } = watching
    view.addEventListener('resize', wait, { signal })
    view.addEventListener('scroll', wait, { signal })
    pages.addEventListener('scroll', wait, { signal })
    pages.addEventListener('touchmove', wait, { signal, passive: true })
    return () => {
      window.clearTimeout(timer)
      watching.abort()
    }
  }, [element])
  return sights
}
