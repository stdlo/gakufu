import { useLayoutEffect, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'

export type Room = { width: number; height: number }

const readers = new WeakMap<Element, () => void>()
let observer: ResizeObserver | undefined

// Has a box read again when it has another size, before what holds it is
// measured and before that is on the screen. All that change together are drawn
// together.
function onResized(element: Element, read: () => void): () => void {
  observer ??= new ResizeObserver((entries) =>
    flushSync(() => {
      for (const { target } of entries) readers.get(target)?.()
    }),
  )
  readers.set(element, read)
  observer.observe(element)
  return () => {
    observer?.unobserve(element)
    readers.delete(element)
  }
}

// How large a box is, in CSS pixels, for what is drawn to its size. It is
// nothing until the box is on the page, which is before it is seen.
export function useRoom(box: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const read = () => {
      const { clientWidth: width, clientHeight: height } = element
      setRoom((before) =>
        before.width === width && before.height === height
          ? before
          : { width, height },
      )
    }
    read()
    return onResized(element, read)
  }, [box])
  return room
}
