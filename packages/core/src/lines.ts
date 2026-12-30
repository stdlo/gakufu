// Where the lines of a score break: where they did in print, after so many
// measures, or wherever the page is full.

import { produce } from 'immer'
import { measureMetaAt, type Score } from './model.ts'

// How a score's lines are broken: where its measures say that they were in
// print, after as many measures as fit, or after a number of them.
export type LineBreaks = 'printed' | 'fit' | number

// The measures that started a line in print, but for the first of the score,
// which goes without saying.
export function printedLines({ measures }: Score): number[] {
  return measures.flatMap(({ starts }, index) => (starts ? [index] : []))
}

// How a score's lines are broken now. One that has printed lines keeps to
// them until something else is chosen.
export function lineBreaksOf(score: Score): LineBreaks {
  return score.lines ?? (printedLines(score).length > 0 ? 'printed' : 'fit')
}

// The score with its lines broken another way. The printed lines are kept
// whatever is chosen, and no choice is what stands for them.
export function setLineBreaks(score: Score, breaks: LineBreaks): Score {
  return produce(score, (draft) => {
    if (breaks === 'printed') delete draft.lines
    else draft.lines = breaks
  })
}

// The measures after the first that a line has to start with, or undefined
// where as many measures stand on each line as fit. A pickup is not one of the
// number its line is to have.
export function lineStarts(score: Score): number[] | undefined {
  const breaks = lineBreaksOf(score)
  if (breaks === 'fit') return undefined
  if (breaks === 'printed') return printedLines(score)
  const first = score.measures[0]?.pickup ? breaks + 1 : breaks
  const starts: number[] = []
  for (let at = first; at < score.measures.length; at += breaks) starts.push(at)
  return starts
}

// Starts a line with a measure, or no longer. The lines are then broken as
// they are printed, or the change would not be seen: of a score with no printed
// lines, that is where they broke after a number of measures.
export function toggleLineStart(score: Score, measure: number): Score {
  if (measure === 0) return score
  const isPrinted = printedLines(score).length > 0
  const kept = isPrinted ? [] : (lineStarts(score) ?? [])
  return produce(score, (draft) => {
    for (const start of kept) measureMetaAt(draft, start).starts = 'line'
    const meta = measureMetaAt(draft, measure)
    if (meta.starts) delete meta.starts
    else meta.starts = 'line'
    delete draft.lines
  })
}
