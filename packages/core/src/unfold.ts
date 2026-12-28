// The order a score's measures are played in: repeats and their endings
// unrolled, and a jump back followed as a player follows it.

import type { Jump, MeasureMeta } from './model.ts'

// Where the repeated section, or the stretch without repeats, that begins
// at `start` stops: the index of the first measure after it. The endings
// that follow a repeat barline still belong to its section.
function sectionEnd(measures: MeasureMeta[], start: number): number {
  const next = measures.findIndex(
    (meta, index) =>
      index > start && (meta.repeatStart || measures[index - 1]?.repeatEnd),
  )
  if (next === -1) return measures.length
  if (!measures[next - 1]?.repeatEnd) return next
  const after = measures.findIndex(
    (meta, index) => index >= next && (meta.repeatStart || !meta.ending),
  )
  return after === -1 ? measures.length : after
}

// Measures from `start` up to but not including `end`, played this many
// times, and for each of them the passes it is played on when not on all.
export type Section = {
  start: number
  end: number
  passes: number
  endings: (number[] | undefined)[]
}

// The last ending of the repeat before `start`, when the next repeat starts
// in it. It says nothing about that one's passes.
function carriedEnding(
  measures: MeasureMeta[],
  start: number,
): number[] | undefined {
  const ending = measures[start]?.ending
  return measures[start - 1]?.repeatEnd && !ending?.includes(1)
    ? ending
    : undefined
}

// Each measure's ending, as far as it is one of this section's own.
function ownEndings(
  measures: MeasureMeta[],
  start: number,
  end: number,
): (number[] | undefined)[] {
  const written = measures.slice(start, end).map(({ ending }) => ending)
  const carried = carriedEnding(measures, start)
  if (!carried) return written
  const after = written.findIndex((ending) => ending?.join() !== carried.join())
  const carriedOver = after === -1 ? written.length : after
  return written.map((ending, index) =>
    index < carriedOver ? undefined : ending,
  )
}

// A repeat barline with no start of its own goes back to the end of the
// repeat before it, or to the start of the score.
export function sections(measures: MeasureMeta[]): Section[] {
  const found: Section[] = []
  let start = 0
  while (start < measures.length) {
    const end = sectionEnd(measures, start)
    const section = measures.slice(start, end)
    const endings = ownEndings(measures, start, end)
    const numbered = endings.flatMap((ending) => ending ?? [])
    // The pass that goes on into the next repeat is one of this one's.
    const last = numbered.length > 0 ? carriedEnding(measures, end) : undefined
    const passes = section.some((meta) => meta.repeatEnd)
      ? Math.max(2, ...numbered, ...(last ?? []))
      : 1
    found.push({ start, end, passes, endings })
    start = end
  }
  return found
}

// How many times the section a measure is in is played.
export function passesThrough(
  measures: MeasureMeta[],
  measure: number,
): number {
  return sections(measures).find(({ end }) => measure < end)?.passes ?? 1
}

// The measures in the order their repeats play them, or with `lastPassOnly`
// once each as the last pass through every repeat plays them. Endings with
// no repeat barline to go back from are all played, one after another:
// recognition can miss the barline, and leaving out music would hide that.
function repeatedOrder(
  measures: MeasureMeta[],
  lastPassOnly = false,
): number[] {
  return sections(measures).flatMap(({ start, passes, endings }) => {
    const section = endings.map((ending, index) => ({
      ending,
      measure: start + index,
    }))
    const played = Array.from({ length: passes }, (_, index) => index + 1)
    return played
      .filter((pass) => !lastPassOnly || pass === passes)
      .flatMap((pass) =>
        section
          .filter(
            ({ ending }) => passes === 1 || !ending || ending.includes(pass),
          )
          .map(({ measure }) => measure),
      )
  })
}

// A jump as it is followed: back from the end of measure `from` to the
// start of measure `to`, and from there as far as `until` says.
type Route = {
  from: number
  to: number
  until:
    | { kind: 'end' }
    | { kind: 'fine'; measure: number }
    | { kind: 'coda'; toCoda: number; coda: number }
}

const GOES_TO_SEGNO: Jump[] = ['ds', 'dsAlFine', 'dsAlCoda']
const STOPS_AT_FINE: Jump[] = ['dcAlFine', 'dsAlFine']
const GOES_TO_CODA: Jump[] = ['dcAlCoda', 'dsAlCoda']

// The measures that have a mark, by their index.
function marked(
  measures: MeasureMeta[],
  mark: 'jump' | 'segno' | 'coda' | 'toCoda' | 'fine',
): number[] {
  return measures.flatMap((meta, index) => (meta[mark] ? [index] : []))
}

// The way a score's jump is followed, or why its jumps cannot be.
function routeOf(measures: MeasureMeta[]): Route | string | undefined {
  const [from, ...moreJumps] = marked(measures, 'jump')
  const [segno, ...moreSegnos] = marked(measures, 'segno')
  const [coda, ...moreCodas] = marked(measures, 'coda')
  const [toCoda, ...moreToCodas] = marked(measures, 'toCoda')
  const [fine, ...moreFines] = marked(measures, 'fine')
  if (moreJumps.length > 0) return 'it has more than one D.C. or D.S.'
  if (moreSegnos.length > 0) return 'it has more than one segno.'
  if (moreCodas.length > 0) return 'it has more than one coda sign.'
  if (moreToCodas.length > 0) return 'it has more than one To Coda.'
  if (moreFines.length > 0) return 'it has more than one Fine.'
  if (toCoda !== undefined && (coda === undefined || coda <= toCoda)) {
    return 'its To Coda has no coda sign after it to go to.'
  }
  const jump = from === undefined ? undefined : measures[from]?.jump
  if (from === undefined || !jump) return undefined
  const goesToSegno = GOES_TO_SEGNO.includes(jump)
  if (goesToSegno && (segno === undefined || segno > from)) {
    return 'its D.S. has no segno before it to go back to.'
  }
  const to = goesToSegno && segno !== undefined ? segno : 0
  const isBetween = (measure: number | undefined): measure is number =>
    measure !== undefined && measure >= to && measure <= from
  // On the way back only the last ending of a repeat is played.
  const playedBack = repeatedOrder(measures, true)
  const passedBy = (sign: string) =>
    `its ${sign} is under an ending that is not played again after the jump.`
  if (goesToSegno && !playedBack.includes(to)) return passedBy('segno')
  if (GOES_TO_CODA.includes(jump)) {
    if (!isBetween(toCoda) || coda === undefined) {
      return 'it is played back to a To Coda that is not there.'
    }
    return playedBack.includes(toCoda)
      ? { from, to, until: { kind: 'coda', toCoda, coda } }
      : passedBy('To Coda')
  }
  // A Fine is where the music ends after a jump back, whether or not the
  // jump's words name it: it is there for nothing else.
  if (isBetween(fine)) {
    return playedBack.includes(fine)
      ? { from, to, until: { kind: 'fine', measure: fine } }
      : passedBy('Fine')
  }
  return STOPS_AT_FINE.includes(jump)
    ? 'it is played back to a Fine that is not there.'
    : { from, to, until: { kind: 'end' } }
}

// Why a score's jumps cannot be followed, as the end of a sentence that
// starts with the score, or undefined when they can or it has none. Such a
// score is played straight through, its repeats taken and its jumps not.
export function jumpProblem(measures: MeasureMeta[]): string | undefined {
  const route = routeOf(measures)
  return typeof route === 'string' ? route : undefined
}

// The measures in the order they are played.
//
// The list always ends. It is at most three lists one after another, each
// made by one walk forward over the sections of the score: the music up to
// the jump, the music played again from where the jump goes, and the coda.
// A walk plays a section as many times as its repeat says, which is no
// more than the highest number an ending has, and never goes back to a
// section it has left. One jump is taken, once: nothing a score holds can
// make a walk start again.
export function playedOrder(measures: MeasureMeta[]): number[] {
  const straight = repeatedOrder(measures)
  const route = routeOf(measures)
  if (!route || typeof route === 'string') return straight
  const { from, to, until } = route
  // The jump is taken the last time its measure is played. On the way
  // back no repeat is taken again, and each is played as on its last pass.
  const first = straight.slice(0, straight.lastIndexOf(from) + 1)
  const stop =
    until.kind === 'fine'
      ? until.measure
      : until.kind === 'coda'
        ? until.toCoda
        : measures.length - 1
  const again = repeatedOrder(measures, true).filter(
    (measure) => measure >= to && measure <= stop,
  )
  if (until.kind !== 'coda') return [...first, ...again]
  // The coda is new music, so its own repeats are taken.
  const coda = straight.filter((measure) => measure >= until.coda)
  return [...first, ...again, ...coda]
}
