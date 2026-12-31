// How what is in the fingering window is arranged: the hands one under another,
// side by side, or side by side with the words of each beside its drawing.

import type { Instrument } from '@gakufu/core'
import type { Size } from './windowBox.ts'

export type Shape = 'tall' | 'wide' | 'low'

// About how large each drawing is at its usual scale.
const DRAWING: Record<Instrument, Size> = {
  guitar: { width: 326, height: 133 },
  piano: { width: 252, height: 84 },
  recorder: { width: 260, height: 156 },
}
// About how much room everything else takes: the window's title in two rows and
// in one, the line over a drawing, the shapes over a neck, the words beside a
// drawing, and what is round and between the hands.
const TITLE = 76
const TITLE_IN_ONE = 44
const LINE = 40
const SHAPES = 88
const WORDS = 148
const AROUND = 24
const BETWEEN = 16
// The least width that the title has one row in, and that a hand has its words
// in one line in beside another, or beside its drawing.
const LEAST_FOR_ONE = 500
const LEAST_FOR_HAND = 256
// How much of the width beside its words a neck has, with the shapes beside it
// where it is alone.
const NECK_BESIDE_SHAPES = 0.6
// How much larger another arrangement has to draw, to be worth a change. An
// edge that is drawn to and fro then changes it once.
const WORTH = 1.45

function total(numbers: number[]): number {
  return numbers.reduce((sum, one) => sum + one, 0)
}

// The scale of the smallest drawing in a window of this size.
function scaleIn(shape: Shape, size: Size, shows: Instrument[]): number {
  const between = BETWEEN * (shows.length - 1)
  const over = (one: Instrument) => LINE + (one === 'guitar' ? SHAPES : 0)
  if (shape === 'tall') {
    const height =
      size.height - TITLE - between - total(shows.map((one) => over(one)))
    const high = height / total(shows.map((one) => DRAWING[one].height))
    const wide = shows.map((one) => (size.width - AROUND) / DRAWING[one].width)
    return Math.min(high, ...wide)
  }
  const each = (size.width - AROUND - between) / shows.length
  if (size.width < LEAST_FOR_ONE || each < LEAST_FOR_HAND) return -Infinity
  const height = size.height - TITLE_IN_ONE
  const beside = shows.join() === 'guitar' ? NECK_BESIDE_SHAPES : 1
  return Math.min(
    ...shows.map((one) => {
      const { width: wide, height: high } = DRAWING[one]
      return shape === 'wide'
        ? Math.min(each / wide, (height - over(one)) / high)
        : Math.min((beside * (each - WORDS)) / wide, height / high)
    }),
  )
}

// The arrangement that draws the largest, or the one there is while no other
// draws much larger.
export function shapeOf(
  size: Size,
  shows: Instrument[],
  before: Shape | undefined,
): Shape {
  const shapes: Shape[] =
    shows.length > 1 ? ['tall', 'wide', 'low'] : ['tall', 'low']
  const scales = shapes.map((shape) => ({
    shape,
    scale: scaleIn(shape, size, shows),
  }))
  const now = scales.find(({ shape }) => shape === before)
  const best = scales.reduce((a, b) => (b.scale > a.scale ? b : a))
  return now && best.scale < now.scale * WORTH ? now.shape : best.shape
}
