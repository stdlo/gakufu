import { useLayoutEffect, useRef } from 'react'
import { saidOf, usePointedAt } from './described.ts'

// Between the words and the control, and the edge of the window.
const GAP = 4

// What says it itself: the status line, and what opens over the page.
const STATUS = '.status'
const OVER = '[popover], [role=menu]'

function hasStatusLine(): boolean {
  const line = document.querySelector(STATUS)
  return line?.checkVisibility({ visibilityProperty: true }) ?? false
}

// Where no status line is, a button says its name and its key under itself once
// the mouse has rested on it, or over itself at the foot of the window. A screen
// reader has it from the button.
export function PointedAt() {
  const control = usePointedAt()
  const box = useRef<HTMLParagraphElement>(null)
  const isSaid = control && !control.closest(OVER) && !hasStatusLine()
  const says = isSaid ? saidOf(control) : undefined

  useLayoutEffect(() => {
    if (!box.current || !control) return
    const { style, offsetWidth, offsetHeight } = box.current
    const { left, right, top, bottom } = control.getBoundingClientRect()
    const middle = (left + right - offsetWidth) / 2
    const most = window.innerWidth - offsetWidth - GAP
    const under = bottom + GAP
    const isLow = under + offsetHeight > window.innerHeight
    style.left = `${Math.max(GAP, Math.min(middle, most))}px`
    style.top = `${isLow ? top - GAP - offsetHeight : under}px`
  }, [control, says])

  if (!says) return null
  return (
    <p key={says} className="pointed-at" aria-hidden="true" ref={box}>
      {says}
    </p>
  )
}
