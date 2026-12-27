// Which measures go on which system.

export type Line = { first: number; count: number }

// Fills each line with as many measures as fit its width, in order. A
// line is narrower by what it starts with (a clef and a key signature,
// which depend on its first measure); a measure wider than a whole line
// gets a line to itself.
export function breakLines(
  widths: number[],
  lineWidth: number,
  lineStart: (first: number) => number,
): Line[] {
  const lines: Line[] = []
  let first = 0
  let used = lineStart(0)
  widths.forEach((width, index) => {
    if (index > first && used + width > lineWidth) {
      lines.push({ first, count: index - first })
      first = index
      used = lineStart(index)
    }
    used += width
  })
  if (widths.length > first) {
    lines.push({ first, count: widths.length - first })
  }
  return lines
}

// The width each measure of a line is drawn at: its own width plus its
// share of the room left over. The last line of a score is stretched
// only a little, so a few closing measures aren't spread across the page.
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
    return width + Math.max(0, share) + (index === 0 ? lineStart : 0)
  })
}
