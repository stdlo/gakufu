// The usual place of the circle, where a tap opens it: the lower corner of the
// music at the thumb's side, which its button stands in, over the row at the
// foot.

import { getSettings } from '../settings.ts'
import { getEditor } from '../store.ts'
import {
  isOfThePage,
  kindSelected,
  type CircleKind,
  type Held,
} from './circles.ts'
import { middleFor, RIM, type Point, type Screen } from './ring.ts'
import { standClear, type Box } from './standing.ts'

// How far over the row at the foot the circle ends, in CSS pixels.
const OVER_ROW = 8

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

// Where the middle of a circle for something stands.
export function usualPlace(kind: CircleKind): Point {
  const screen = screenNow()
  const stage = document.querySelector('.stage')?.getBoundingClientRect()
  const { left, right, bottom } = stage ?? screen
  const row = document.querySelector('.foot .cells')?.getBoundingClientRect()
  const foot = Math.min(bottom, row?.top ?? bottom) - OVER_ROW
  const usual = middleFor(
    { x: getSettings().thumb === 'left' ? left : right, y: foot - RIM },
    screen,
  )
  const tapped = isOfThePage(kind) ? undefined : boxOfSelected()
  return standClear(
    usual,
    tapped && onceInSight(tapped, screen.top, foot),
    screen,
  )
}

// The middle of the round button, which a circle at its usual place comes out
// of and goes back into.
export function buttonPlace(): Point | undefined {
  const box = document.querySelector('.circle-button')?.getBoundingClientRect()
  return box && { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

// The circle at its usual place for the note, rest, or measure that is selected
// while the score is changed, as Change opens it.
export function heldAtUsualPlace(): Held | undefined {
  const editor = getEditor()
  const { name } = editor.mode
  const held = kindSelected(editor)
  const hasCircle =
    held?.kind === 'note' ||
    held?.kind === 'rest' ||
    held?.kind === 'several' ||
    held?.kind === 'measure'
  if (!held || !hasCircle || (name !== 'normal' && name !== 'measures')) {
    return undefined
  }
  const stands = usualPlace(held.kind)
  return { ...held, at: stands, place: 'usual', stands }
}
