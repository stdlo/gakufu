// The usual place of the circle, where a tap opens it: the lower corner of the
// music at the thumb's side, which its button stands in.

import { getSettings } from '../settings.ts'
import { getEditor } from '../store.ts'
import { kindSelected, type Held } from './circles.ts'
import type { Point } from './ring.ts'

// How far the button's middle is from the corner, in CSS pixels, and how far
// over the foot of the music a circle's middle stands to be whole over the bar
// there.
const FROM_CORNER = 42
const OVER_FOOT = 138

export function usualPlace(): Point {
  const stage = document.querySelector('.stage')?.getBoundingClientRect()
  const { left = 0, right = innerWidth, bottom = innerHeight } = stage ?? {}
  const isLeft = getSettings().thumb === 'left'
  return {
    x: isLeft ? left + FROM_CORNER : right - FROM_CORNER,
    y: bottom - OVER_FOOT,
  }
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
  return { ...held, at: usualPlace(), place: 'usual' }
}
