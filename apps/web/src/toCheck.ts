// Everything in a score that may be wrong and wants a look, as one list in
// the order of the music: measures that don't add up, notes an import or a
// take was unsure of, a measure an import added as a guess, notes the
// instrument cannot play, and a jump that cannot be followed.

import {
  beatOf,
  dropStalePasses,
  durationTicks,
  jumpProblem,
  measureFullness,
  measureMetaAt,
  measureNumbers,
  measureTicks,
  pickupAfter,
  staffMeasureAt,
  tabPositions,
  unsureFrom,
  voiceTicks,
  type MeasureRef,
  type Part,
  type Pass,
  type Score,
  type StaffMeasure,
  type TimeSignature,
} from '@gakufu/core'
import { recorderNote } from '@gakufu/theory'

export type CheckKind =
  | 'short'
  | 'long'
  | 'page'
  | 'take'
  | 'guess'
  | 'unsure'
  | 'low'
  | 'high'
  | 'unplayable'
  | 'jump'

export type Check = {
  // The same for as long as the same thing is to check in the same place.
  key: string
  kind: CheckKind
  // Every staff's measure it is about, in the order of the score.
  at: MeasureRef[]
  first: number
  last: number
  // What is wrong and where, as a whole sentence.
  says: string
  // What passing it as right keeps, for a finding that is worked out from
  // the notes. An unsure measure is passed by taking its mark off.
  passes: Pass[]
  // For measures that are all as long as one another: the time signature
  // their notes add up to, when there is one.
  time?: TimeSignature
}

// One thing found in one staff's measure.
type Finding = {
  kind: CheckKind
  // What it is known by where it is passed, and told from another by.
  words: string
  // What findings are one line under: every staff and measure in a row
  // that has the same.
  group: string
  // The notes it is about, for a finding that counts them.
  count: number
  ticks?: number
}

const UNSURE_KINDS: CheckKind[] = ['page', 'take', 'guess', 'unsure']

// Whether a finding is passed by taking the measure's mark off.
export function isUnsureKind(kind: CheckKind): boolean {
  return UNSURE_KINDS.includes(kind)
}

function lengthFinding(score: Score, at: MeasureRef): Finding[] {
  const fullness = measureFullness(score, at)
  if (!fullness) return []
  // Too long is said of the longest voice, and too short of the first,
  // since a voice after it may end early.
  const lengths = staffMeasureAt(score, at).voices.map(voiceTicks)
  const ticks = fullness === 'over' ? Math.max(...lengths) : (lengths[0] ?? 0)
  const whole = measureTicks(measureMetaAt(score, at.measure).time)
  const kind = fullness === 'over' ? 'long' : 'short'
  const words = `${kind} ${ticks} of ${whole}`
  return [{ kind, words, group: words, count: 0, ticks }]
}

function unsureFinding(measure: StaffMeasure): Finding[] {
  const from = unsureFrom(measure)
  if (!from) return []
  const kind = from === 'unknown' ? 'unsure' : from
  return [{ kind, words: kind, group: kind, count: 0 }]
}

// How many of a measure's notes its instrument cannot play, and whether
// they are all too low for it or all too high.
function rangeFinding(
  part: Part,
  measure: StaffMeasure,
  at: number,
): Finding[] {
  const events = measure.voices.flatMap((voice) =>
    voice.events.map(({ notes }) => notes),
  )
  const { recorder, tuning } = part
  let low = 0
  let high = 0
  let other = 0
  if (recorder) {
    for (const note of events.flat()) {
      const { problem } = recorderNote(note, recorder)
      if (problem === 'too low') low += 1
      else if (problem === 'too high') high += 1
      else if (problem) other += 1
    }
  } else if (tuning) {
    other = events
      .flatMap((notes) => tabPositions(notes, tuning, part.capo))
      .filter((place) => place === undefined).length
  }
  const count = low + high + other
  if (count === 0) return []
  const kind =
    count === low ? 'low' : count === high ? 'high' : ('unplayable' as const)
  return [{ kind, words: `${kind} ${count}`, group: `${kind} ${at}`, count }]
}

// Whether the instrument of each of these measures can play all its notes.
export function isInRange(score: Score, measures: MeasureRef[]): boolean {
  return measures.every((at) => {
    const part = score.parts[at.part]
    const measure = part?.staves[at.staff]?.measures[at.measure]
    return (
      !part || !measure || rangeFinding(part, measure, at.part).length === 0
    )
  })
}

// Where a score's jump is and why it cannot be followed, when that is so. A
// To Coda, a sign, or a Fine can be what is wrong with no jump in the score.
function brokenJump(
  score: Score,
): { measure: number; why: string } | undefined {
  const why = jumpProblem(score.measures)
  if (!why) return undefined
  const jump = score.measures.findIndex((meta) => meta.jump !== undefined)
  const sign = score.measures.findIndex(
    ({ toCoda, segno, coda, fine }) => toCoda ?? segno ?? coda ?? fine,
  )
  return { measure: jump === -1 ? sign : jump, why }
}

// Everything the notes of a staff's measure give to check, passed or not.
function workedOutAt(
  score: Score,
  at: MeasureRef,
  jump: ReturnType<typeof brokenJump>,
): Finding[] {
  const part = score.parts[at.part]
  const measure = part?.staves[at.staff]?.measures[at.measure]
  if (!part || !measure) return []
  const jumps: Finding[] =
    jump?.measure === at.measure
      ? [{ kind: 'jump', words: `jump ${jump.why}`, group: 'jump', count: 0 }]
      : []
  return [
    ...lengthFinding(score, at),
    ...rangeFinding(part, measure, at.part),
    ...jumps,
  ]
}

// What was last found in a staff's measure, and what besides the measure
// itself decided it. A change to a score leaves nearly every measure the
// object it was, so a long score is not read whole for each changed note.
const lastFound = new WeakMap<
  StaffMeasure,
  { decidedBy: unknown[]; findings: Finding[] }
>()

// What is left to check in a staff's measure.
function findingsAt(
  score: Score,
  at: MeasureRef,
  jump: ReturnType<typeof brokenJump>,
): Finding[] {
  const part = score.parts[at.part]
  const measure = part?.staves[at.staff]?.measures[at.measure]
  if (!part || !measure) return []
  // The time and the pickups a measure's length is held to, what its
  // instrument can play, the part a finding is grouped under, and a jump
  // from the measure that cannot be followed.
  const decidedBy = [
    score.measures[at.measure],
    pickupAfter(score, at.measure),
    part.recorder,
    part.tuning,
    part.capo,
    at.part,
    jump?.measure === at.measure ? jump.why : undefined,
  ]
  const last = lastFound.get(measure)
  if (last?.decidedBy.every((by, index) => by === decidedBy[index])) {
    return last.findings
  }
  const findings = [
    ...workedOutAt(score, at, jump).filter(
      ({ words }) => !measure.passed?.includes(words),
    ),
    ...unsureFinding(measure),
  ]
  lastFound.set(measure, { decidedBy, findings })
  return findings
}

// The score without the passes of findings that are no longer made.
export function withoutStalePasses(score: Score): Score {
  const jump = brokenJump(score)
  return dropStalePasses(score, (at, finding) =>
    workedOutAt(score, at, jump).some(({ words }) => words === finding),
  )
}

const HANDS = ['right hand', 'left hand']

// Where a line is, after its measure: nothing when it is every staff of
// the score, and otherwise the part, and the hand when it is one of two.
function staffWords(score: Score, at: MeasureRef[]): string {
  const [first] = at
  const part = first && score.parts[first.part]
  if (!first || !part) return ''
  const staves = new Set(at.map(({ staff }) => staff))
  const everyStaff = score.parts.reduce(
    (sum, { staves }) => sum + staves.length,
    0,
  )
  const ofOneMeasure = at.filter(({ measure }) => measure === first.measure)
  if (ofOneMeasure.length === everyStaff) return ''
  // A part has no name of its own, so it is told by its place and its
  // instrument.
  const name =
    score.parts.length > 1
      ? `, part ${first.part + 1} (${part.instrument})`
      : ''
  const hand =
    part.staves.length > 1 && staves.size === 1 ? `, ${HANDS[first.staff]}` : ''
  return name + hand
}

function beatsOf(ticks: number, time: TimeSignature): number {
  return Math.round((ticks / durationTicks(beatOf(time))) * 100) / 100
}

function counted(count: number): string {
  return count === 1 ? '1 note is' : `${count} notes are`
}

// What is wrong, as the end of a sentence that starts with the place.
function wrongWords(score: Score, finding: Finding, at: MeasureRef): string {
  const { kind, count, ticks = 0 } = finding
  const instrument = score.parts[at.part]?.instrument
  const { time } = measureMetaAt(score, at.measure)
  switch (kind) {
    case 'short':
    case 'long': {
      const beats = beatsOf(ticks, time)
      const wanted = beatsOf(measureTicks(time), time)
      return `${beats} ${beats === 1 ? 'beat' : 'beats'} where the time signature wants ${wanted}.`
    }
    case 'page':
      return 'the import was unsure of these notes.'
    case 'take':
      return 'a note played in here was not heard clearly.'
    case 'guess':
      return 'this held chord is a guess.'
    case 'unsure':
      return 'these notes were left unsure.'
    case 'low':
      return `${counted(count)} too low for the ${instrument}.`
    case 'high':
      return `${counted(count)} too high for the ${instrument}.`
    case 'unplayable':
      return `${counted(count)} out of the ${instrument}’s range.`
    case 'jump':
      return finding.words.slice('jump '.length)
  }
}

// The time signature that measures of this length would be whole in, when
// it is a whole number of the beats the signature counts in.
function timeOf(ticks: number, time: TimeSignature): TimeSignature | undefined {
  const beats = ticks / (measureTicks(time) / time.beats)
  return Number.isInteger(beats) && beats > 0
    ? { beats, beatType: time.beatType }
    : undefined
}

// A line being put together: one finding in each staff's measure that
// shares it, over the measures in a row that do.
type Found = { at: MeasureRef; finding: Finding }
type Line = { group: string; staves: string; found: Found[] }

// The findings of one measure, each with the staves that share it. One on
// every staff of the score is a line; any other is a line for each part.
function linesAt(
  score: Score,
  measure: number,
  jump: ReturnType<typeof brokenJump>,
): Line[] {
  const refs = score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff, measure })),
  )
  const found = refs.flatMap((at) =>
    findingsAt(score, at, jump).map((finding) => ({ at, finding })),
  )
  if (found.length === 0) return []
  const shared = Object.values(
    Object.groupBy(found, ({ finding }) => finding.group),
  )
  return shared.flatMap((sharing = []) => {
    const lines =
      sharing.length === refs.length
        ? [sharing]
        : Object.values(Object.groupBy(sharing, ({ at }) => at.part))
    return lines.flatMap((line = []) => {
      const [first] = line
      if (!first) return []
      const staves = line.map(({ at }) => `${at.part}.${at.staff}`).join(' ')
      return [{ group: first.finding.group, staves, found: line }]
    })
  })
}

// Whether measures in a row with the same finding are one line. An unsure
// measure is looked at and passed by itself.
function joinsRuns(kind: CheckKind): boolean {
  return !isUnsureKind(kind) && kind !== 'jump'
}

function checkOf(score: Score, numbers: number[], line: Line): Check[] {
  const [head] = line.found
  if (!head) return []
  const at = line.found.map((found) => found.at)
  const first = head.at.measure
  const last = at.at(-1)?.measure ?? first
  const place =
    numbers[first] === 0
      ? 'The pickup measure'
      : first === last
        ? `Measure ${numbers[first]}`
        : `Measures ${numbers[first]} to ${numbers[last]}`
  const count = line.found.reduce((sum, { finding }) => sum + finding.count, 0)
  const wrong = wrongWords(score, { ...head.finding, count }, head.at)
  const { kind, ticks } = head.finding
  const time =
    ticks !== undefined && first !== last
      ? timeOf(ticks, measureMetaAt(score, first).time)
      : undefined
  return [
    {
      key: `${first} ${line.group} on ${line.staves}`,
      kind,
      at,
      first,
      last,
      says: `${place}${staffWords(score, at)}: ${wrong}`,
      passes: isUnsureKind(kind)
        ? []
        : line.found.map((found) => ({
            at: found.at,
            finding: found.finding.words,
          })),
      ...(time && { time }),
    },
  ]
}

function build(score: Score): Check[] {
  const jump = brokenJump(score)
  const lines: Line[] = []
  // The lines that the next measure may still be joined to.
  let open = new Map<string, Line>()
  for (const [measure, meta] of score.measures.entries()) {
    const next = new Map<string, Line>()
    for (const line of linesAt(score, measure, jump)) {
      const key = `${line.group} on ${line.staves}`
      const before = open.get(key)
      const kind = line.found[0]?.finding.kind
      const joins = kind !== undefined && joinsRuns(kind) && !meta.pickup
      if (before && joins) {
        before.found.push(...line.found)
        next.set(key, before)
      } else {
        lines.push(line)
        if (joins) next.set(key, line)
      }
    }
    open = next
  }
  const numbers = measureNumbers(score.measures)
  return lines.flatMap((line) => checkOf(score, numbers, line))
}

let last: { score: Score; list: Check[] } | undefined

// What is left to check in a score. It is worked out once for a score and
// kept until the score is another, so moving about in a score costs
// nothing.
export function toCheck(score: Score): Check[] {
  if (last?.score !== score) last = { score, list: build(score) }
  return last.list
}
