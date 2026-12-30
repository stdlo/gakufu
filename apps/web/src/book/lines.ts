// The lines written on one page of a book, as they are kept and as they are sent
// to another device. Each has a count of how often it was put there or taken
// away, so that two devices that wrote on the page while apart have both's
// lines, and one that was erased stays so: of a line that both know, the one
// with the higher count was done to last.

import { INKS, type Stroke } from '@gakufu/pages'

// A line, or that it was erased. An odd count is a line that is there, and one
// from before lines were counted was put there once.
export type Line = { count?: number } & (
  | { stroke: Stroke }
  | { erased: number }
)

const countOf = ({ count = 1 }: Line) => count

export function idOfLine(line: Line): number {
  return 'stroke' in line ? line.stroke.id : line.erased
}

// A line that was put there, where `before` is what is known of it.
export function putThere(stroke: Stroke, before: Line | undefined): Line {
  const count = before ? countOf(before) : 0
  return { stroke, count: count % 2 === 0 ? count + 1 : count }
}

export function takenAway(id: number, before: Line | undefined): Line {
  const count = before ? countOf(before) : 1
  return { erased: id, count: count % 2 === 1 ? count + 1 : count }
}

// All of two devices' lines, the first written first.
export function linesTogether(ours: Line[], theirs: Line[]): Line[] {
  const lines = new Map(ours.map((line) => [idOfLine(line), line]))
  for (const line of theirs) {
    const own = lines.get(idOfLine(line))
    if (!own || countOf(line) > countOf(own)) lines.set(idOfLine(line), line)
  }
  return [...lines.values()].toSorted(
    (one, other) => idOfLine(one) - idOfLine(other),
  )
}

// Places are sent as whole numbers, each as what it differs from the one before,
// in this many steps across the page: finer than any screen shows, and a tenth
// of the bytes.
const STEPS = 50_000

// A line as the numbers it is sent as: its id, its count, and for one that is
// there its ink, how thick it is, and its places.
function numbersOf(line: Line): number[] {
  const start = [idOfLine(line), countOf(line)]
  if (!('stroke' in line)) return start
  const { ink, width, points } = line.stroke
  const places = points.map((place) => Math.round(place * STEPS))
  return [
    ...start,
    INKS.indexOf(ink),
    Math.round(width * STEPS),
    ...places.map((place, at) => place - (places[at - 2] ?? 0)),
  ]
}

function lineOf([id = 0, count = 1, ...rest]: number[]): Line {
  if (rest.length === 0) return { erased: id, count }
  const [ink = 0, width = 0, ...steps] = rest
  const places: number[] = []
  for (const [at, step] of steps.entries()) {
    places.push(step + (places[at - 2] ?? 0))
  }
  return {
    count,
    stroke: {
      id,
      ink: INKS[ink] ?? 'black',
      width: width / STEPS,
      points: places.map((place) => place / STEPS),
    },
  }
}

export function linesToSend(lines: Line[]): number[][] {
  return lines
    .toSorted((one, other) => idOfLine(one) - idOfLine(other))
    .map(numbersOf)
}

export function linesSent(sent: number[][]): Line[] {
  return sent.map(lineOf)
}
