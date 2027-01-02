// Where on the original pages the measures that are compared are, and how the
// page is laid behind a box so that they fill it.

import type { Score } from '@gakufu/core'
import type { Layout, MeasureBox, PageLayout } from '@gakufu/omr-client'
import type { CSSProperties } from 'react'

export type OnPages = {
  // The page they are on, counted from 0. Of measures on two pages it is that of
  // the first.
  page: number
  // Their places on it, or that of the measure that is the nearest before them
  // where they have none of their own.
  boxes: MeasureBox[]
  isTheirs: boolean
}

function boxesOf(
  layout: Layout,
  recognized: ReadonlySet<number>,
): Pick<OnPages, 'page' | 'boxes'> | undefined {
  for (const [page, { measures }] of layout.pages.entries()) {
    const boxes = measures.filter(({ measure }) => recognized.has(measure))
    if (boxes.length > 0) return { page, boxes }
  }
  return undefined
}

// Nothing where no measure of the score has a place on its pages.
export function onPages(
  score: Score,
  layout: Layout,
  measures: number[],
): OnPages | undefined {
  const readAs = (measure: number) => {
    const recognized = score.measures[measure]?.recognized
    return recognized === undefined ? [] : [recognized]
  }
  const theirs = boxesOf(layout, new Set(measures.flatMap(readAs)))
  if (theirs) return { ...theirs, isTheirs: true }
  const [first = 0] = measures
  const all = score.measures.map((_, measure) => measure)
  const near = [...all.slice(0, first).toReversed(), ...all.slice(first)]
  for (const measure of near) {
    const its = boxesOf(layout, new Set(readAs(measure)))
    if (its) return { ...its, isTheirs: false }
  }
  return undefined
}

// How much higher than a line of music the box it is shown in is, for what
// stands over and under its staves, and how much wider than the measures.
const ROOM_UP = 1.3
const ROOM_ACROSS = 1.08

function middleOf(numbers: number[]): number {
  const middle = Math.floor(numbers.length / 2)
  return numbers.toSorted((a, b) => a - b)[middle] ?? 1
}

// The page's size and place in the box, which is a container that its size is
// read from. Its lines of music are as high as the box, and so are as large from
// one measure to the next, but where the measures would then not fit in it. The
// measures are in its middle, but by an edge of the page, which stays at the box's.
export function closeUp(page: PageLayout, boxes: MeasureBox[]): CSSProperties {
  const { width, height, measures } = page
  const left = Math.min(...boxes.map((box) => box.left))
  const right = Math.max(...boxes.map((box) => box.right))
  const top = Math.min(...boxes.map((box) => box.top))
  const bottom = Math.max(...boxes.map((box) => box.bottom))
  const line = middleOf(measures.map((box) => box.bottom - box.top))
  const high = Math.max(line * ROOM_UP, bottom - top)
  const wide = (right - left) * ROOM_ACROSS
  const size = `min(${(100 * width) / high}cqh, ${(100 * width) / wide}cqw)`
  // How far the measures' middle is from the page's top left corner, as a share
  // of the page's width.
  const across = (left + right) / 2 / width
  const down = (top + bottom) / 2 / width
  const inMiddle = `50cqw - ${across} * ${size}`
  return {
    aspectRatio: `${width} / ${height}`,
    width: size,
    left: `clamp(min(0px, 100cqw - ${size}), ${inMiddle}, max(0px, 100cqw - ${size}))`,
    top: `calc(50cqh - ${down} * ${size})`,
  }
}
