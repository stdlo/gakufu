// Which lines of a book of music begin a piece, as far as the page shows it.
//
// A piece ends in the thin and the thick bar line of an end, and the next
// begins with its number or its name, more space over it, an indent, or
// another number of staves played together. Both are asked for: a movement
// within a piece has the one, and a measure's number over a line the other. A
// time signature is no sign of a new piece, so none is looked for.

import type { PrintedLine, PrintedPage } from './printedLines.ts'

// How much more space than a page's lines mostly have over them says that a
// piece begins, and how far a line is indented, in the distance between two
// lines of a staff.
const WIDER = 1.3
const INDENT = 1.5

function spaceOver(line: PrintedLine, before: PrintedLine): number {
  return (line.top - before.bottom) / line.unit
}

// The value a quarter of these are under: on a page of short pieces, most of
// the lines may be the first of one.
function lowQuarter(numbers: number[]): number {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 4)] ?? 0
}

function middle(numbers: number[]): number {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0
}

// For every line of the pages in order, whether it begins a piece. The first
// always does.
export function linesThatBegin(pages: PrintedPage[]): boolean[] {
  let before: PrintedLine | undefined
  return pages.flatMap(({ lines }) => {
    const usual = lowQuarter(
      lines.flatMap((line, index) => {
        const above = lines[index - 1]
        return above ? [spaceOver(line, above)] : []
      }),
    )
    const margin = middle(lines.map(({ left }) => left))
    return lines.map((line, index) => {
      const last = before
      before = line
      if (!last) return true
      const isFirstOnPage = index === 0
      const isApart =
        (!isFirstOnPage && spaceOver(line, last) > WIDER * usual) ||
        line.left - margin > INDENT * line.unit ||
        line.staves !== last.staves
      // The space over a page's first line says nothing, and a piece that has
      // ended doesn't go on over the page.
      if (last.end === 'final') return isFirstOnPage || line.isNamed || isApart
      // A line inside a piece can end in a repeat too, so it takes more.
      return last.end === 'repeat' && line.isNamed && isApart
    })
  })
}
