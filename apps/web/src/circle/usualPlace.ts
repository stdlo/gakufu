// The usual place of the circle, where a tap opens it: over the bar at the foot, in
// the middle of a narrow page, and on a wider one in the corner at the thumb's
// side.

import { getSettings } from '../settings.ts'
import { getEditor } from '../store.ts'
import { hasCircle, kindSelected, type Held } from './circles.ts'
import { middleFor, RIM, type Point, type Screen } from './ring.ts'
import { standClear, type Box } from './standing.ts'

// How far the circle is from the bar at the foot and from the side of the page,
// in CSS pixels.
const GAP = 8
// The widest a page is, in CSS pixels, that has the circle in its middle.
export const NARROW = 660

// The screen less what covers its edges.
function screenNow(): Screen {
  const style = getComputedStyle(document.documentElement)
  const inset = (edge: string) =>
    Number.parseFloat(style.getPropertyValue(`--inset-${edge}`)) || 0
  return {
    left: inset('left'),
    top: inset('top'),
    right: innerWidth - inset('right'),
    bottom: innerHeight - inset('bottom'),
  }
}

// Round all that is selected, or nothing where that is not drawn.
function boxOfSelected(): Box | undefined {
  const marks = [
    ...document.querySelectorAll('.overlay :is(.selected, .measure)'),
  ].map((mark) => mark.getBoundingClientRect())
  if (marks.length === 0) return undefined
  return {
    left: Math.min(...marks.map(({ left }) => left)),
    top: Math.min(...marks.map(({ top }) => top)),
    right: Math.max(...marks.map(({ right }) => right)),
    bottom: Math.max(...marks.map(({ bottom }) => bottom)),
  }
}

// Where it will be once it is changed, which scrolls it into sight by as little
// as shows it: what was tapped may be under the row that came at the tap.
function onceInSight(box: Box, top: number, foot: number): Box {
  const down =
    box.bottom > foot ? foot - box.bottom : Math.max(0, top - box.top)
  return { ...box, top: box.top + down, bottom: box.bottom + down }
}

// Where the middle of the circle for what is selected stands.
export function usualPlace(): Point {
  const screen = screenNow()
  const stage = document.querySelector('.stage')?.getBoundingClientRect()
  const { left, right, bottom } = stage ?? screen
  const row = document.querySelector('.foot .cells')?.getBoundingClientRect()
  const barTop = row?.top ?? bottom
  const foot = Math.min(bottom, barTop) - GAP
  const isLeft = getSettings().thumb === 'left'
  const side = isLeft ? left + GAP + RIM : right - GAP - RIM
  const x = right - left <= NARROW ? (left + right) / 2 : side
  const box = boxOfSelected()
  return standClear(
    middleFor({ x, y: foot - RIM }, screen),
    box && onceInSight(box, screen.top, foot),
    { ...screen, bottom: barTop },
  )
}

// The circle at its usual place for what is selected, as the button of the bar
// opens it, which it comes out of. What is typed at a note has none.
export function heldAtUsualPlace(button: Element): Held | undefined {
  const chosen = kindSelected(getEditor())
  if (!chosen || !hasCircle(chosen.kind)) return undefined
  const { left, top, width, height } = button.getBoundingClientRect()
  return {
    ...chosen,
    at: { x: left + width / 2, y: top + height / 2 },
    place: 'usual',
    stands: usualPlace(),
  }
}
