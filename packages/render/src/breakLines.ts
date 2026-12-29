// Which measures go on which system.

export type Line = { first: number; count: number }

// How many measures the line that starts at measure `first` holds, in a
// score of `total` measures: as many as fit, in order. `fits` says whether
// the line's first so many measures fit its width, which is narrower by
// what the line starts with, a clef and a key signature, and what it ends
// with, a warning of a new key or time on the next. A measure wider than a
// whole line gets a line to itself.
//
// `before` is how many measures the line held when a line last started
// here. If they still fit it keeps them, so an edit that narrows or widens
// one measure doesn't shift every line after it.
//
// `fits` answers undefined where a measure's width is not known yet. The
// line can't be told then either, and the answer is undefined.
//
// A line being filled ends before a measure that `isHeld` says another
// line may not lose.
export function fillLine(
  first: number,
  total: number,
  fits: (count: number) => boolean,
  before?: number,
  isHeld?: (measure: number) => boolean,
): number
export function fillLine(
  first: number,
  total: number,
  fits: (count: number) => boolean | undefined,
  before?: number,
  isHeld?: (measure: number) => boolean,
): number | undefined
export function fillLine(
  first: number,
  total: number,
  fits: (count: number) => boolean | undefined,
  before?: number,
  isHeld: (measure: number) => boolean = () => false,
): number | undefined {
  if (before !== undefined) {
    const stillFits = fits(before)
    if (stillFits === undefined) return undefined
    if (stillFits) return before
  }
  let count = 1
  while (first + count < total && !isHeld(first + count)) {
    const fitsOneMore = fits(count + 1)
    if (fitsOneMore === undefined) return undefined
    if (!fitsOneMore) break
    count += 1
  }
  return count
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
