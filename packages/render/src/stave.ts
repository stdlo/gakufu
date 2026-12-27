// What a stave carries besides its notes: clef, signatures, barlines,
// marks, and the lines that join it to the staves around it.

import {
  measureFullness,
  quartersIn,
  tempoBeatOf,
  type KeySignature,
  type MeasureMeta,
  type MeasureRef,
  type Part,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import {
  Barline,
  Stave,
  StaveConnector,
  StaveModifierPosition,
  StaveTempo,
  TimeSignature,
  VoltaType,
  type RenderContext,
  type StaveConnectorType,
} from 'vexflow/bravura'
import { keyName, vexClef } from './engrave.ts'
import { SPACE } from './rows.ts'

// The small 8 under a guitar's clef and over a soprano recorder's.
const OCTAVE_MARK: Partial<Record<StaffMeasure['clef'], string>> = {
  treble8vb: '8vb',
  treble8va: '8va',
}

function sameKey(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.key.fifths === b?.key.fifths
}

function sameTime(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.time.beats === b?.time.beats && a.time.beatType === b.time.beatType
}

function sameEnding(a: MeasureMeta | undefined, b: MeasureMeta): boolean {
  return a?.ending?.join() === b.ending?.join()
}

// The clef, signatures, barlines, and marks one measure's stave carries.
export function dressStave(
  stave: Stave,
  score: Score,
  index: number,
  clefs: {
    now: StaffMeasure['clef']
    before: StaffMeasure['clef'] | undefined
  },
  isSystemStart: boolean,
  // The line the top of tempo marks and ending brackets sits on, for the
  // staff that carries them.
  marksLine: number | undefined,
  // The number printed at the start of the system, if one is.
  measureNumber: number | undefined,
  hasOctaveMarks: boolean,
): void {
  const meta = score.measures[index]
  if (!meta) return
  const before = score.measures[index - 1]
  const after = score.measures[index + 1]
  if (isSystemStart || clefs.now !== clefs.before) {
    stave.addClef(
      vexClef(clefs.now),
      'default',
      hasOctaveMarks ? OCTAVE_MARK[clefs.now] : undefined,
    )
  }
  if (isSystemStart ? meta.key.fifths !== 0 : !sameKey(meta, before)) {
    stave.addKeySignature(
      keyName(meta.key),
      isSystemStart || !before ? undefined : keyName(before.key),
    )
  }
  if (!sameTime(meta, before)) {
    stave.addTimeSignature(`${meta.time.beats}/${meta.time.beatType}`)
  }
  if (meta.repeatStart) stave.setBegBarType(Barline.type.REPEAT_BEGIN)
  if (meta.repeatEnd) stave.setEndBarType(Barline.type.REPEAT_END)
  else if (!after) stave.setEndBarType(Barline.type.END)
  if (marksLine === undefined) return
  if (measureNumber !== undefined) stave.setMeasure(measureNumber)
  const marksTop = stave.getYForLine(marksLine)
  if (meta.tempo !== undefined) {
    const { base, dots } = tempoBeatOf(meta)
    const perMinute = meta.tempo / quartersIn({ base, dots })
    stave.setTempo(
      { bpm: Math.round(perMinute * 10) / 10, duration: base, dots },
      marksTop + 1.6 * SPACE - stave.getYForTopText(1),
    )
  }
  if (meta.ending) {
    const begins = !sameEnding(before, meta)
    const ends = !after || !sameEnding(after, meta)
    const type = begins
      ? ends
        ? VoltaType.BEGIN_END
        : VoltaType.BEGIN
      : ends
        ? VoltaType.END
        : VoltaType.MID
    stave.setVoltaType(
      type,
      begins ? `${meta.ending.join(', ')}.` : '',
      marksTop - stave.getYForTopText(stave.getNumLines()),
    )
  }
}

// Puts a tempo mark over the time signature, where the stave shows one.
export function placeTempo(stave: Stave): void {
  const [tempo] = stave.getModifiers(undefined, StaveTempo.CATEGORY)
  const [time] = stave.getModifiers(
    StaveModifierPosition.BEGIN,
    TimeSignature.CATEGORY,
  )
  if (!tempo || !time) return
  const shifted = stave.getX() + stave.getModifierXShift(tempo.getPosition())
  tempo.setXShift(time.getX() - shifted)
}

// A bar over a staff's measure whose notes don't add up to its time
// signature, in a group the page colours: `short` or `long`.
export function flagFullness(
  ctx: RenderContext,
  stave: Stave,
  score: Score,
  ref: MeasureRef,
): void {
  const fullness = measureFullness(score, ref)
  if (!fullness) return
  ctx.openGroup(fullness === 'under' ? 'short' : 'long')
  ctx.fillRect(
    stave.getX() + 4,
    stave.getYForLine(0) - SPACE,
    stave.getWidth() - 8,
    3,
  )
  ctx.closeGroup()
}

export type PartStaves = { part: Part; staves: Stave[] }

// The lines that join staves: a line down the left of the whole system,
// a brace on a piano's two staves, and each barline carried across the
// staves of its part.
export function connect(
  ctx: RenderContext,
  parts: PartStaves[],
  meta: MeasureMeta,
  isSystemStart: boolean,
  isLastMeasure: boolean,
): void {
  const join = (staves: Stave[], type: StaveConnectorType) => {
    const top = staves[0]
    const bottom = staves.at(-1)
    if (!top || !bottom || top === bottom) return
    new StaveConnector(top, bottom).setType(type).setContext(ctx).draw()
  }
  if (isSystemStart) {
    join(
      parts.flatMap((entry) => entry.staves),
      'singleLeft',
    )
  }
  for (const { part, staves } of parts) {
    if (isSystemStart && part.instrument === 'piano') join(staves, 'brace')
    if (meta.repeatStart) join(staves, 'boldDoubleLeft')
    join(
      staves,
      meta.repeatEnd || isLastMeasure ? 'boldDoubleRight' : 'singleRight',
    )
  }
}

// What a system adds in front of its first measure: a clef and a key
// signature of so many sharps or flats.
export function systemStartWidth(key: KeySignature): number {
  const stave = new Stave(0, 0, 400)
  stave.addClef('treble')
  if (key.fifths !== 0) stave.addKeySignature(keyName(key))
  return stave.getNoteStartX()
}
