// The notes of a page that a notation program drew, read from where the signs
// of its music font stand and from its lines, beams, and curves. Nothing here
// looks at a picture, so it doesn't misread as what does. It tells each note's
// pitch and length, and nothing of voices, rests, or when a note starts.

import type { Alter } from '@gakufu/core'
import { headsOn, heightOn, SMALL, type Head } from './engravedHeads.ts'
import { systemsOf, type Staff, type System } from './engravedStaves.ts'
import { isIn, isLevel, type Curve, type Sign, type Signs } from './signs.ts'

// Each staff's notes in a measure, from the left, each in words: its letter
// with its sharps or flats, its octave, how many of it make a whole note, and
// its dots, as “f#4 8.”.
export type EngravedMeasure = {
  // Which line of music on the page it is in, from the top: the middle of that
  // in the PDF's own unit.
  y: number
  staves: string[][]
}

// SMuFL's signs, by their places in it.
const ACCIDENTALS = new Map<number, Alter>([
  [0xe260, -1],
  [0xe261, 0],
  [0xe262, 1],
  [0xe263, 2],
  [0xe264, -2],
])
const NATURAL = 0xe261
const SHARP = 0xe262
const FLAT = 0xe260
const TIMES = { first: 0xe080, last: 0xe08b }
// The octaves a sign over or under the staff moves its notes by.
const OCTAVES = new Map([
  [0xe510, 1],
  [0xe511, 1],
  [0xe512, 1],
  [0xe51c, -1],
])

// A note's place counts the seven letters up from C of octave 0.
const place = (letter: number, octave: number) => octave * 7 + letter
const LETTERS = 'cdefgab'
const [C, F, G] = [0, 3, 4]
// The note that each clef puts on the line it stands on.
const CLEFS = new Map([
  [0xe050, place(G, 4)],
  [0xe07a, place(G, 4)],
  [0xe052, place(G, 3)],
  [0xe053, place(G, 5)],
  [0xe062, place(F, 3)],
  [0xe07c, place(F, 3)],
  [0xe064, place(F, 2)],
  [0xe065, place(F, 4)],
  [0xe05c, place(C, 4)],
  [0xe07b, place(C, 4)],
])
const TREBLE = { note: place(G, 4), height: 2 }

// The letters that a key's sharps and flats are for, in their order.
const SHARPS = [3, 0, 4, 1, 5, 2, 6]
const FLATS = [6, 2, 5, 1, 4, 0, 3]

// How each accidental is written in a note's words.
export const MARKS: Record<Alter, string> = {
  [-2]: 'bb',
  [-1]: 'b',
  0: '',
  1: '#',
  2: '##',
}

// What goes on from one measure of a staff to the next: its clef, by the note
// it puts at a height, its key, and what the last measure's notes were raised
// by, which a tie takes over the bar line.
type Going = {
  clef: { note: number; height: number }
  key: Map<number, Alter>
  last: Map<number, Alter>
}

const letterOf = (note: number) => ((note % 7) + 7) % 7
// The accidentals of a staff: each note's own, and those of its keys.
type Accidentals = { of: Map<Head, Alter>; keys: Sign[][] }

function accidentalsOn(
  signs: Sign[],
  heads: Head[],
  staff: Staff,
  edges: number[],
): Accidentals {
  const { space } = staff
  const groups: Sign[][] = []
  for (const sign of signs.filter(({ code }) => ACCIDENTALS.has(code))) {
    const last = groups.at(-1)?.at(-1)
    if (last && sign.x - last.x < 1.6 * space) groups.at(-1)?.push(sign)
    else groups.push([sign])
  }
  const found: Accidentals = { of: new Map(), keys: [] }
  for (const group of groups) {
    const [first] = group
    const last = group.at(-1)
    if (!first || !last) continue
    const start = edges.findLast((x) => x < first.x + 0.5 * space) ?? staff.left
    const end = edges.find((x) => x > last.x) ?? staff.right
    const next = heads.find(({ x }) => x > last.x)
    // A key has more room after it than a note's own accidental has, or a time
    // signature there. One sign alone is a key only at an end of a measure.
    const isAtAnEnd =
      !heads.some(({ x }) => x > start && x < first.x) ||
      !heads.some(({ x }) => x > last.x && x < end)
    const hasRoom =
      !next ||
      next.x - last.x - last.width > 1.2 * space ||
      signs.some(({ code, x }) => isIn(code, TIMES) && x > last.x && x < next.x)
    const isKey =
      hasRoom && (isAtAnEnd || group.length > 1) && first.size > SMALL * space
    if (isKey) {
      found.keys.push(group)
      continue
    }
    for (const sign of group) {
      const height = heightOn(staff, sign.y)
      const isSmall = sign.size < SMALL * space
      const head = heads.find(
        (one) =>
          one.height === height &&
          one.isSmall === isSmall &&
          one.x > sign.x &&
          one.x - sign.x < 7 * space,
      )
      if (head) found.of.set(head, ACCIDENTALS.get(sign.code) ?? 0)
    }
  }
  return found
}

function noteAt({ clef }: Going, height: number): number {
  return clef.note + height - clef.height
}

// The key a group of signs says, by the letters it raises or lowers, or nothing
// where they stand in no key's order. Naturals alone take away a key, and say
// so of each of its letters.
function keyOf(
  group: Sign[],
  staff: Staff,
  going: Going,
): Going['key'] | undefined {
  const lettersOf = (code: number) =>
    group
      .filter((sign) => sign.code === code)
      .map(({ y }) => letterOf(noteAt(going, heightOn(staff, y))))
  const [sharps, flats] = [lettersOf(SHARP), lettersOf(FLAT)]
  const isInOrder =
    sharps.every((letter, index) => letter === SHARPS[index]) &&
    flats.every((letter, index) => letter === FLATS[index])
  const naturals = lettersOf(NATURAL)
  const isCancelled =
    naturals.length !== group.length ||
    (naturals.length === going.key.size &&
      naturals.every((letter) => going.key.has(letter)))
  if (!isInOrder || !isCancelled) return undefined
  return new Map([
    ...sharps.map((letter): [number, Alter] => [letter, 1]),
    ...flats.map((letter): [number, Alter] => [letter, -1]),
  ])
}

// How far a line over or under a staff with “8va” before it goes.
type OctaveLine = { left: number; right: number; by: number; staff: number }

function octaveLinesOn(system: System, { signs, lines }: Signs): OctaveLine[] {
  const { staves } = system
  const { space, left: from } = staves[0] ?? { space: 0, left: 0 }
  const [top, bottom] = [system.rooms[0]?.top, system.rooms.at(-1)?.bottom]
  return signs.flatMap((sign): OctaveLine[] => {
    const by = OCTAVES.get(sign.code)
    if (by === undefined || top === undefined || bottom === undefined) return []
    if (sign.y < top || sign.y > bottom || sign.x < from - space) return []
    const staff =
      by > 0
        ? staves.findIndex((one) => one.top > sign.y)
        : staves.findLastIndex((one) => one.bottom < sign.y)
    const line = lines
      .filter(
        (one) =>
          isLevel(one) &&
          one.right - one.left > space &&
          Math.abs(one.top - sign.y) < 2.5 * space &&
          one.left > sign.x &&
          one.left < sign.x + 6 * space,
      )
      .toSorted((a, b) => a.left - b.left)[0]
    const right = line ? line.right + 0.5 * space : sign.x + 2 * space
    return staff === -1 ? [] : [{ left: sign.x - space, right, by, staff }]
  })
}

// Whether a tie ends at a head from one at the same height before the bar line,
// or from the start of the line of music.
function isTiedTo(
  head: Head,
  curves: Curve[],
  heads: Head[],
  bar: number,
  { left, space }: Staff,
): boolean {
  return curves.some(
    (curve) =>
      Math.abs(curve.right - head.x) < 1.6 * space &&
      Math.abs(curve.to - head.y) < 1.3 * space &&
      Math.abs(curve.from - curve.to) < 0.3 * space &&
      curve.left < bar &&
      (curve.left < left + 12 * space ||
        heads.some(
          ({ x, y, width }) =>
            Math.abs(y - head.y) < 0.2 &&
            Math.abs(x + width - curve.left) < 1.6 * space,
        )),
  )
}

// Reads the notes of one system. `going` is each staff's clef and key as the
// system before left them, and is changed to how this one does.
function readSystem(
  system: System,
  allStaves: Staff[],
  signs: Signs,
  going: Going[],
): EngravedMeasure[] {
  const { staves, rooms, edges } = system
  const heads = headsOn(system, allStaves, signs).toSorted((a, b) => a.x - b.x)
  const octaveLines = octaveLinesOn(system, signs)
  const first = staves[0]
  const last = staves.at(-1)
  if (!first || !last) return []
  const measures: EngravedMeasure[] = edges.slice(1).map(() => ({
    y: (first.top + last.bottom) / 2,
    staves: staves.map(() => []),
  }))

  for (const [index, staff] of staves.entries()) {
    const { space } = staff
    const { top = 0, bottom = 0 } = rooms[index] ?? {}
    const own = signs.signs
      .filter(
        ({ x, y }) =>
          y > top &&
          y < bottom &&
          x > staff.left - 1 &&
          x < staff.right + 2 * space,
      )
      .toSorted((a, b) => a.x - b.x)
    const onStaff = heads.filter((head) => head.staff === index)
    const { of, keys } = accidentalsOn(own, onStaff, staff, edges)
    const state = (going[index] ??= {
      clef: TREBLE,
      key: new Map(),
      last: new Map(),
    })
    let raised = new Map<number, Alter>()
    let sounded = new Map<number, Alter>()

    function read(head: Head, measure: number) {
      const note = noteAt(state, head.height)
      const sign = of.get(head)
      if (sign !== undefined) raised.set(note, sign)
      if (head.isSmall) return
      const before = state.last.get(note)
      const isTied =
        sign === undefined &&
        !raised.has(note) &&
        before !== undefined &&
        isTiedTo(head, signs.curves, heads, edges[measure] ?? 0, staff)
      const by = isTied
        ? before
        : (raised.get(note) ?? state.key.get(letterOf(note)) ?? 0)
      sounded.set(note, by)
      const octaves = octaveLines
        .filter(
          (line) =>
            line.staff === index && head.x > line.left && head.x < line.right,
        )
        .reduce((sum, line) => sum + line.by, 0)
      const letter = LETTERS[letterOf(note)] ?? ''
      const octave = Math.floor(note / 7) + octaves
      measures[measure]?.staves[index]?.push(
        `${letter}${MARKS[by]}${octave} ${head.length}${'.'.repeat(head.dots)}`,
      )
    }

    // What stands on the staff, from the left: each clef and key changes how
    // the notes after it are read.
    const steps = [
      ...own.flatMap((sign) => {
        const note = CLEFS.get(sign.code)
        if (note === undefined) return []
        const height = heightOn(staff, sign.y)
        return [{ x: sign.x, take: () => void (state.clef = { note, height }) }]
      }),
      ...keys.flatMap((group) => {
        const take = () => {
          state.key = keyOf(group, staff, state) ?? state.key
        }
        return group[0] ? [{ x: group[0].x, take }] : []
      }),
      ...onStaff.map((head) => ({
        x: head.x,
        take: (measure: number) => read(head, measure),
      })),
    ].toSorted((a, b) => a.x - b.x)

    // A line of music says its key again. One that says none has none.
    const second = edges[1] ?? staff.right
    if (!keys.some(([sign]) => sign && sign.x < second)) state.key = new Map()

    let measure = 0
    for (const { x, take } of steps) {
      while (x > (edges[measure + 1] ?? Infinity) - 0.2 * space) {
        measure += 1
        state.last = sounded
        raised = new Map()
        sounded = new Map()
      }
      take(measure)
    }
    state.last = sounded
  }
  return measures
}

// Reads the notes of some pages that follow one another, with which page each
// measure is on, from 0. A page that no notation program drew has none.
export function engravedMeasures(
  pages: Signs[],
): (EngravedMeasure & { page: number })[] {
  const going: Going[] = []
  return pages.flatMap((signs, page) => {
    const systems = systemsOf(signs)
    const staves = systems.flatMap((system) => system.staves)
    return systems
      .flatMap((system) => readSystem(system, staves, signs, going))
      .map((measure) => ({ ...measure, page }))
  })
}
