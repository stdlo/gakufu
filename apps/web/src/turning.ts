// Turning the page: where a screen of the score starts after a turn. The
// score is one column of lines, so a turn brings the next screenful up, with
// the last line of the screen before at its top: the eye is on that line as
// the page turns, and finds it again where it starts.

// A line of the score, from its top to its bottom in pixels from the top of
// the page, which has the title over the first line.
export type Line = { top: number; bottom: number }

// A screen may stand a little off a line it shows whole, as after a browser
// rounds where it scrolled to.
const NEAR = 2

// How much of a screen a turn goes by where a line is higher than the
// screen, so that some of what was read is still there.
const STEP = 0.85

// Where a screen that starts at `top` and is `height` high starts after a
// turn forward: at its last whole line, or with no more than one whole line
// on it, at the next line that starts under its top. `end` is where the page
// ends: with its last line, or with the text under that, which is turned
// through as far as it goes. Nothing when that end is on the screen, since
// there is nothing more to turn to.
export function turnedOn(
  lines: Line[],
  top: number,
  height: number,
  end: number,
): number | undefined {
  if (end <= top + height + NEAR) return undefined
  const last = lines.findLastIndex((line) => line.bottom <= top + height + NEAR)
  if (last === lines.length - 1) {
    const lastTop = lines[last]?.top ?? 0
    const next = lastTop > top + NEAR ? lastTop : top + STEP * height
    return Math.min(next, end - height)
  }
  const first = lines.findIndex((line) => line.top >= top - NEAR)
  const lastWhole = lines[last]
  if (lastWhole && first !== -1 && last > first) return lastWhole.top
  const next = lines.find((line) => line.top > top + NEAR)
  return next && next.top <= top + height ? next.top : top + STEP * height
}

// Where the last screen starts, which a turn back past the top of the next score
// of a list goes to: as a turn back does from under all there is.
export function lastScreen(lines: Line[], height: number, end: number): number {
  return turnedBack(lines, end, height) ?? 0
}

// Where it starts after a turn back: where the line at its top is the last
// whole line, or at the line before when the two do not fit one screen. From the
// text under the last line it goes back by most of a screen, until that line
// can be on it. With
// the first line it goes to the page's top, where the title is, and from
// there nowhere. Where the title leaves too little room for all that came
// before what was at the top of the screen, it stops at the first line on
// the way, so that no turn passes music over.
export function turnedBack(
  lines: Line[],
  top: number,
  height: number,
): number | undefined {
  if (top <= NEAR) return undefined
  const startOf = (line: Line) =>
    line === lines[0] && top <= height + NEAR ? 0 : line.top
  const above = lines.filter((line) => line.top < top - NEAR)
  const before = above.at(-1)
  if (!before) return 0
  if (before.bottom - before.top > height) {
    return Math.max(startOf(before), top - STEP * height)
  }
  const seenTo = lines[above.length]?.bottom ?? Math.max(before.bottom, top)
  const fitting = above.find((line) => seenTo - line.top <= height + NEAR)
  const isInText = above.length === lines.length && top > before.bottom
  if (!fitting && isInText) return top - STEP * height
  return startOf(fitting ?? before)
}
