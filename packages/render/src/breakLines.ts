// Which measures go on which system.

export type Line = { first: number; count: number }

// Fills each line with as many measures as fit its width, in order. A
// line is narrower by its `margins`: what it starts with, a clef and a key
// signature, and what it ends with, a warning of a new key or time on the
// next. A measure wider than a whole line gets a line to itself.
//
// `keep` is how the score was broken before. A line that still starts at
// the same measure and still fits keeps its measures, so an edit that
// narrows or widens one measure doesn't shift every line after it. The
// last line is always filled afresh, since measures are added there.
export function breakLines(
  widths: number[],
  lineWidth: number,
  margins: (first: number, count: number) => number,
  keep: Line[] = [],
): Line[] {
  const kept = new Map(
    keep.slice(0, -1).map((line) => [line.first, line.count]),
  )
  const widthOf = (first: number, count: number) =>
    widths.slice(first, first + count).reduce((sum, width) => sum + width, 0)
  const lines: Line[] = []
  let first = 0
  while (first < widths.length) {
    const fits = (count: number) =>
      widthOf(first, count) <= lineWidth - margins(first, count)
    const before = kept.get(first)
    let count = 1
    if (before !== undefined && fits(before)) {
      count = before
    } else {
      while (first + count < widths.length && fits(count + 1)) {
        count += 1
      }
    }
    lines.push({ first, count })
    first += count
  }
  return lines
}

// The width each measure of a line is drawn at: its own width plus its
// share of the room left over. The last line of a score is stretched
// only a little, so a few closing measures aren't spread across the page.
// A measure wider than a whole line is drawn closer, to end with the page.
export function justify(
  widths: number[],
  lineWidth: number,
  lineStart: number,
  isLastLine: boolean,
): number[] {
  const natural = widths.reduce((sum, width) => sum + width, 0)
  const spare = lineWidth - lineStart - natural
  const stretch = isLastLine ? Math.min(spare, natural * 0.25) : spare
  return widths.map((width, index) => {
    const share = natural > 0 ? (width / natural) * stretch : 0
    return width + share + (index === 0 ? lineStart : 0)
  })
}
