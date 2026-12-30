// The tempo marks, the signs of jumps, and the starts of printed lines that
// are left when measures are taken out of a score. One on a measure that is
// gone moves to a measure that stays, so that what is left is played in the
// order and at the speed it was, on the lines it was on.

import type { MeasureMeta } from './model.ts'
import { closesBefore, firstTempo, hasTempoMark, speedSet } from './pace.ts'
import { readTempoWords, type TempoWordsMeaning } from './tempoWords.ts'
import { jumpProblem, playedOrder } from './unfold.ts'

type Kind = TempoWordsMeaning['kind']

function saysKind({ tempoWords }: MeasureMeta, kind: Kind): boolean {
  return tempoWords !== undefined && readTempoWords(tempoWords)?.kind === kind
}

// Whether the tempo mark on a measure is a gradual change that still goes on
// at a later one.
function goesOn(measures: MeasureMeta[], mark: number, to: number): boolean {
  const meta = measures[mark]
  return (
    meta !== undefined &&
    saysKind(meta, 'change') &&
    !measures.some(
      (_, index) =>
        index > mark && index <= to && closesBefore(measures, index),
    )
  )
}

// The measure after those that are gone, with the tempo they left the music
// in unless it sets its own.
function withTempo(
  measures: MeasureMeta[],
  from: number,
  count: number,
  meta: MeasureMeta,
): MeasureMeta {
  const after = from + count
  const last = measures.findLastIndex(
    (one, index) => index >= from && index < after && hasTempoMark(one),
  )
  const mark = measures[last]
  if (!mark || speedSet(meta) !== undefined || saysKind(meta, 'tempoPrimo')) {
    return meta
  }
  const speed = measures
    .slice(from, after)
    .findLast(
      (one) => speedSet(one) !== undefined || saysKind(one, 'tempoPrimo'),
    )
  const numbered = { ...meta }
  if (speed) {
    numbered.tempo = speedSet(speed) ?? firstTempo(measures)
    if (speed.tempoBeat) numbered.tempoBeat = speed.tempoBeat
  }
  if (meta.tempoWords !== undefined) return numbered
  const { tempoWords } = mark
  const givesNoSpeed =
    tempoWords !== undefined && readTempoWords(tempoWords) === undefined
  if (tempoWords && (givesNoSpeed || goesOn(measures, last, after))) {
    return { ...numbered, tempoWords }
  }
  if (speed) {
    // The mark that set the speed is the one that holds. Its words say the
    // number themselves when it has none.
    if (!speed.tempoWords || saysKind(speed, 'change')) return numbered
    const said = speed.tempo === undefined ? meta : numbered
    return { ...said, tempoWords: speed.tempoWords }
  }
  // An "a tempo" is needed only where a change before it goes on.
  const before = measures.findLastIndex(
    (one, index) => index < from && hasTempoMark(one),
  )
  return tempoWords && goesOn(measures, before, from)
    ? { ...meta, tempoWords }
    : meta
}

const SIGNS = ['segno', 'coda', 'toCoda', 'fine', 'jump'] as const

type Signs = Partial<Record<(typeof SIGNS)[number], boolean>>

// The signs of jumps on the measures that are gone, moved: one that stands at
// a measure's start to the measure after, and one at its end to the measure
// before. Those named in `without` are left out.
function withSigns(
  gone: MeasureMeta[],
  left: MeasureMeta[],
  from: number,
  without: Signs,
): MeasureMeta[] {
  const moved = left.map((meta) => ({ ...meta }))
  const next = moved[from]
  const before = moved[from - 1]
  const isMoved = (sign: (typeof SIGNS)[number]) =>
    !without[sign] && gone.some((meta) => meta[sign])
  if (next && isMoved('segno')) next.segno = true
  if (next && isMoved('coda')) next.coda = true
  if (before && isMoved('toCoda')) before.toCoda = true
  if (before && isMoved('fine')) before.fine = true
  if (before && isMoved('jump')) {
    before.jump ??= gone.findLast((meta) => meta.jump)?.jump
  }
  return moved
}

function withoutSigns(meta: MeasureMeta): MeasureMeta {
  const plain = { ...meta }
  for (const sign of SIGNS) delete plain[sign]
  return plain
}

// Moves the signs of jumps so that what is left is played in the order it
// was: all of them, or if that is another order as few less as will do, or
// none at all, as when everything that a jump played again is gone.
function carryJumps(
  measures: MeasureMeta[],
  left: MeasureMeta[],
  from: number,
  count: number,
): MeasureMeta[] {
  const gone = measures.slice(from, from + count)
  const signs = SIGNS.filter((sign) => gone.some((meta) => meta[sign]))
  if (signs.length === 0) return left
  const moved = withSigns(gone, left, from, {})
  if (jumpProblem(measures)) return moved
  const order = playedOrder(measures)
    .filter((index) => index < from || index >= from + count)
    .map((index) => (index < from ? index : index - count))
  // Every choice of signs to leave out, those with fewest first.
  const choices = signs
    .reduce<Signs[]>(
      (all, sign) => [
        ...all,
        ...all.map((without) => ({ ...without, [sign]: true })),
      ],
      [{}],
    )
    .toSorted((a, b) => Object.keys(a).length - Object.keys(b).length)
  const ways = [
    ...choices.map((without) => withSigns(gone, left, from, without)),
    left.map(withoutSigns),
  ]
  return (
    ways.find(
      (way) => !jumpProblem(way) && playedOrder(way).join() === order.join(),
    ) ?? moved
  )
}

// The measure after those that are gone starts the printed line, or the page,
// that one of them did.
function withLineStart(gone: MeasureMeta[], meta: MeasureMeta): MeasureMeta {
  const starts = gone.map((one) => one.starts)
  if (starts.includes('page')) return { ...meta, starts: 'page' }
  return starts.includes('line') ? { ...meta, starts: 'line' } : meta
}

// What the measures that are left say, `left` as they are without the marks
// of the `count` measures from `from` on that are gone from `measures`.
export function withMarksOfGone(
  measures: MeasureMeta[],
  left: MeasureMeta[],
  from: number,
  count: number,
): MeasureMeta[] {
  const first = firstTempo(measures)
  const gone = measures.slice(from, from + count)
  const carried = carryJumps(measures, left, from, count).map((meta, index) =>
    index === from
      ? withLineStart(gone, withTempo(measures, from, count, meta))
      : meta,
  )
  // The first measure starts the first line without saying so.
  delete carried[0]?.starts
  // "Tempo I" says its number once the first tempo is another.
  if (firstTempo(carried) === first) return carried
  return carried.map((meta) =>
    meta.tempo === undefined && saysKind(meta, 'tempoPrimo')
      ? { ...meta, tempo: first }
      : meta,
  )
}
