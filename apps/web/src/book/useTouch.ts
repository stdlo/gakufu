import { useEffect, useRef, useState } from 'react'

// How far a finger goes sideways to turn the page, in CSS pixels, and how much
// further than up or down.
const SWIPE = 40
const SWIPE_SLANT = 2
// How long a page is held to be shown the other way, in milliseconds, and how
// far a finger may slip meanwhile, and while it presses a button.
const HOLD = 400
export const SLIP = 10

// What a finger or the mouse does on the pages: a tap on either side turns,
// and one in the middle brings the bars back or puts them away; a finger drawn
// sideways turns; and while the page is held it is shown as it was. Pages that
// were made larger are moved by a finger and not turned.
export function useTouch(props: {
  isLarger: boolean
  onTurn: (direction: 1 | -1) => void
  onMiddle: () => void
}) {
  const { isLarger, onTurn, onMiddle } = props
  const [isHeld, setHeld] = useState(false)
  const pressed = useRef<{
    pointerId: number
    x: number
    y: number
    timer: number
  }>(undefined)
  // A press that has done something is no tap when it ends.
  const isDone = useRef(false)

  function letGo() {
    window.clearTimeout(pressed.current?.timer)
    pressed.current = undefined
    setHeld(false)
  }
  useEffect(() => letGo, [])

  // For a press that is not the page's to answer, as the pencil's is not, nor
  // that of the hand that rests beside it.
  function ignore() {
    letGo()
    isDone.current = true
  }

  const handlers = {
    onPointerDown(event: React.PointerEvent) {
      letGo()
      isDone.current = false
      // A second finger is a pinch, and so is what the first goes on to do.
      if (!event.isPrimary) {
        isDone.current = true
        return
      }
      if (event.button !== 0) return
      const timer = window.setTimeout(() => {
        isDone.current = true
        setHeld(true)
      }, HOLD)
      const { pointerId, clientX: x, clientY: y } = event
      pressed.current = { pointerId, x, y, timer }
    },
    onPointerMove(event: React.PointerEvent) {
      const from = pressed.current
      if (from?.pointerId !== event.pointerId) return
      const slip = Math.hypot(event.clientX - from.x, event.clientY - from.y)
      if (slip > SLIP) window.clearTimeout(from.timer)
    },
    onPointerUp(event: React.PointerEvent) {
      const from = pressed.current
      letGo()
      if (from?.pointerId !== event.pointerId || isDone.current) return
      if (event.pointerType === 'mouse' || isLarger) return
      const across = event.clientX - from.x
      const along = event.clientY - from.y
      if (Math.abs(across) < SWIPE) return
      isDone.current = true
      // As a page is turned: drawn to the left, it goes on.
      if (Math.abs(across) > SWIPE_SLANT * Math.abs(along)) {
        onTurn(across < 0 ? 1 : -1)
      }
    },
    onPointerCancel: letGo,
    onContextMenu(event: React.MouseEvent) {
      // A long press on a tablet asks for a menu, which a page has none of.
      if (isHeld) event.preventDefault()
    },
    onClick(event: React.MouseEvent) {
      if (isDone.current) return
      const view = window.visualViewport
      const [left, width] = view
        ? [view.offsetLeft, view.width]
        : [0, window.innerWidth]
      const third = Math.floor(((event.clientX - left) / width) * 3)
      if (third === 1) onMiddle()
      else onTurn(third < 1 ? -1 : 1)
    },
  }
  return { isHeld, ignore, handlers }
}
