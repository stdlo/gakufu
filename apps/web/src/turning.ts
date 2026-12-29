// Turning the page: where a screen of the score starts after a turn. The
// score is one column of lines, so a turn brings the next screenful up, with
// the last line of the screen before at its top: the eye is on that line as
// the page turns, and finds it again where it starts.

// A line of the score, from its top to its bottom in the page's own pixels.
export type Line = { top: number; bottom: number }

// A screen may stand a little off a line it shows whole, as after a browser
// rounds where it scrolled to.
const NEAR = 2

// How much of a screen a turn goes by where a line is higher than the
// screen, so that some of what was read is still there.
const STEP = 0.85

// Where a screen that starts at `top` and is `height` high starts after a
// turn forward: at its last whole line, or with no more than one whole line
// on it, at the next line that starts under its top. Nothing when the
// score's last line is on it whole, since there is nothing more to turn to.
export function turnedOn(
  lines: Line[],
  top: number,
  height: number,
): number | undefined {
  const last = lines.findLastIndex((line) => line.bottom <= top + height + NEAR)
  if (last === lines.length - 1) return undefined
  const first = lines.findIndex((line) => line.top >= top - NEAR)
  const lastWhole = lines[last]
  if (lastWhole && first !== -1 && last > first) return lastWhole.top
  const next = lines.find((line) => line.top > top + NEAR)
  return next && next.top <= top + height ? next.top : top + STEP * height
}

// Where it starts after a turn back: where the line at its top is the last
// whole line, or at the line before when the two do not fit one screen. With
// the first line it goes to the page's top, where the title is, and from
// there nowhere.
export function turnedBack(
  lines: Line[],
  top: number,
  height: number,
): number | undefined {
  if (top <= NEAR) return undefined
  const above = lines.filter((line) => line.top < top - NEAR)
  const before = above.at(-1)
  if (!before) return 0
  if (before.bottom - before.top > height) {
    return Math.max(before.top, top - STEP * height)
  }
  const atTop = lines[above.length] ?? before
  const fitting = above.find((line) => atTop.bottom - line.top <= height + NEAR)
  const start = fitting ?? before
  return start === above[0] ? 0 : start.top
}
