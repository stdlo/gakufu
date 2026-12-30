// What was written on a book's pages, and taking it back. Each thing done is a
// step on one page: the lines it put there and those it took away.

import type { Stroke } from './marks.ts'

export type Step = {
  // The page's own number in the book, and not its place among the pages.
  page: number
  come: readonly Stroke[]
  gone: readonly Stroke[]
}

export type Writing = {
  // The lines on each page that has any, the first written first.
  strokes: ReadonlyMap<number, readonly Stroke[]>
  // What can be taken back, and what was and can be done again.
  done: readonly Step[]
  undone: readonly Step[]
}

export const NOTHING_WRITTEN: Writing = {
  strokes: new Map(),
  done: [],
  undone: [],
}

export function strokesOn(writing: Writing, page: number): readonly Stroke[] {
  return writing.strokes.get(page) ?? []
}

// The same step the other way round.
function reversed({ page, come, gone }: Step): Step {
  return { page, come: gone, gone: come }
}

function strokesAfter(
  strokes: Writing['strokes'],
  { page, come, gone }: Step,
): Writing['strokes'] {
  const dropped = new Set(gone.map(({ id }) => id))
  const left = (strokes.get(page) ?? []).filter(({ id }) => !dropped.has(id))
  const after = new Map(strokes)
  after.set(
    page,
    [...left, ...come].toSorted((one, other) => one.id - other.id),
  )
  return after
}

// What is there once a step is done. What was taken back on the page before
// can then not be done again.
export function stepped(writing: Writing, step: Step): Writing {
  return {
    strokes: strokesAfter(writing.strokes, step),
    done: [...writing.done, step],
    undone: writing.undone.filter(({ page }) => page !== step.page),
  }
}

// The writing with the last step taken back, or done again, that was made on
// one of the pages in sight, and the step that does it.
export type Changed = { writing: Writing; step: Step }

export function takenBack(
  { strokes, done, undone }: Writing,
  inSight: number[],
): Changed | undefined {
  const last = done.findLast(({ page }) => inSight.includes(page))
  if (!last) return undefined
  const step = reversed(last)
  const writing = {
    strokes: strokesAfter(strokes, step),
    done: done.filter((one) => one !== last),
    undone: [...undone, last],
  }
  return { writing, step }
}

export function doneAgain(
  { strokes, done, undone }: Writing,
  inSight: number[],
): Changed | undefined {
  const step = undone.findLast(({ page }) => inSight.includes(page))
  if (!step) return undefined
  const writing = {
    strokes: strokesAfter(strokes, step),
    done: [...done, step],
    undone: undone.filter((one) => one !== step),
  }
  return { writing, step }
}
