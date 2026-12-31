// How the parts of a piece are laid on the screens that a reader turns: each
// whole where that can be read, side by side on a screen on its side, short
// ones under each other, and a page too large for the screen in steps.

export type Size = { width: number; height: number }

// Some of a part, from one share of its height to another, and where it stands
// on the screen in CSS pixels.
export type Placed = {
  part: number
  from: number
  to: number
  left: number
  top: number
  width: number
  height: number
}

export type Screen = Placed[]

// The room between two pages side by side.
const GAP = 8
// A page narrower than this, in CSS pixels, is too small to be read from. A
// tablet on its side has two that wide between the browser's bars and the
// app's.
const LEAST_WIDTH = 440
// How much smaller than alone two pages may be side by side.
const LEAST_BESIDE = 0.85
// How much of a screen a turn goes by on a page higher than the screen, so
// that the line at its foot is there again.
const STEP = 0.85
// How finely it is tried how large a short piece fits one screen.
const TRIED = 0.02

type Column = { placed: Placed[]; height: number }

// The parts under each other, in columns no higher than the screen. `highs` is
// how high each part is where it is one wide.
function columnsOf(highs: number[], width: number, height: number): Column[] {
  const columns: Column[] = []
  for (const [part, high] of highs.entries()) {
    const tall = high * width
    const last = columns.at(-1)
    const fits = last && last.height + tall <= height + 1
    const column = fits ? last : { placed: [], height: 0 }
    if (!fits) columns.push(column)
    const top = column.height
    column.placed.push({
      part,
      from: 0,
      to: 1,
      left: 0,
      top,
      width,
      height: tall,
    })
    column.height += tall
  }
  return columns
}

// The columns on their screens, so many on each, in the middle.
function screensOf(columns: Column[], beside: number, screen: Size): Screen[] {
  const screens: Screen[] = []
  for (let at = 0; at < columns.length; at += beside) {
    const shown = columns.slice(at, at + beside)
    const width = shown[0]?.placed[0]?.width ?? 0
    const all = width * shown.length + GAP * (shown.length - 1)
    // Pages side by side stand on one line, and what fills no page starts at
    // the top, where a page would.
    const highest = Math.max(...shown.map((column) => column.height))
    const top = Math.max(0, (screen.height - highest) / 2)
    screens.push(
      shown.flatMap(({ placed }, index) =>
        placed.map((one) => ({
          ...one,
          left: (screen.width - all) / 2 + index * (width + GAP),
          top: one.top + top,
        })),
      ),
    )
  }
  return screens
}

// Each part as wide as the screen, and one higher than it in steps.
function inSteps(highs: number[], screen: Size): Screen[] {
  const { width, height } = screen
  return highs.flatMap((high, part) => {
    const tall = high * width
    if (tall <= height) {
      return screensOf(columnsOf([high], width, height), 1, screen).map((one) =>
        one.map((placed) => ({ ...placed, part })),
      )
    }
    const steps = Math.ceil((tall - height) / (height * STEP)) + 1
    return Array.from({ length: steps }, (_, step): Screen => {
      const top = Math.min(step * height * STEP, tall - height)
      const [from, to] = [top / tall, (top + height) / tall]
      return [{ part, from, to, left: 0, top: 0, width, height }]
    })
  })
}

// Lays the parts on screens. `highs` is each part's height as a share of its
// width: every part is shown as wide as the others.
export function screensFor(highs: number[], screen: Size): Screen[] {
  if (highs.length === 0) return []
  const highest = Math.max(...highs)
  const alone = Math.min(screen.width, screen.height / highest)
  if (alone < Math.min(screen.width, LEAST_WIDTH)) {
    return inSteps(highs, screen)
  }
  // As large as it goes on one screen, if that can be read.
  const least = Math.min(screen.width, Math.max(LEAST_WIDTH, alone / 2))
  const half = Math.min((screen.width - GAP) / 2, alone)
  for (let width = alone; width >= least; width -= alone * TRIED) {
    for (const beside of width <= half ? [1, 2] : [1]) {
      const columns = columnsOf(highs, width, screen.height)
      if (columns.length <= beside) return screensOf(columns, beside, screen)
    }
  }
  const isBeside = half >= LEAST_WIDTH && half >= alone * LEAST_BESIDE
  const width = isBeside ? half : alone
  return screensOf(
    columnsOf(highs, width, screen.height),
    isBeside ? 2 : 1,
    screen,
  )
}
