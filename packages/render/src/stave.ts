// What a stave carries besides its notes: clef, signatures, barlines,
// marks, and the lines that join it to the staves around it.

import {
  measureFullness,
  measureMetaAt,
  quartersIn,
  staffMeasureAt,
  tempoBeatOf,
  type Clef,
  type KeySignature,
  type MeasureMeta,
  type MeasureRef,
  type Part,
  type Score,
} from '@gakufu/core'
import {
  Barline,
  Element,
  Stave,
  StaveConnector,
  StaveModifierPosition,
  StaveTempo,
  TimeSignature,
  VoltaType,
  type RenderContext,
  type StaveConnectorType,
  type StaveTempoOptions,
} from 'vexflow/bravura'
import { SPACE } from './rows.ts'
import { changeWords } from './signWords.ts'
import { measuresOf, staffSlots, type StaffSlot } from './staff.ts'
import { vexClef } from './staveNote.ts'

const KEY_NAMES = [
  'Cb',
  'Gb',
  'Db',
  'Ab',
  'Eb',
  'Bb',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
]

// VexFlow names a key signature by its major key.
function keyName(key: KeySignature): string {
  return KEY_NAMES[key.fifths + 7] ?? 'C'
}

// The small 8 under a guitar's clef and over a soprano recorder's.
const OCTAVE_MARK: Partial<Record<Clef, string>> = {
  treble8vb: '8vb',
  treble8va: '8va',
}

function sameKey(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.key.fifths === b?.key.fifths
}

function sameTime(a: MeasureMeta, b: MeasureMeta | undefined): boolean {
  return a.time.beats === b?.time.beats && a.time.beatType === b.time.beatType
}

function timeName({ time }: MeasureMeta): string {
  return `${time.beats}/${time.beatType}`
}

function sameEnding(a: MeasureMeta | undefined, b: MeasureMeta): boolean {
  return a?.ending?.join() === b.ending?.join()
}

// The barline at the start of a system. A repeat sign stands after the clef
// there, and VexFlow would draw a line at the left edge too, which a single
// staff has none of.
class SystemStartBarline extends Barline {
  override drawVerticalBar(): void {}
}

class SystemStartStave extends Stave {
  constructor(...options: ConstructorParameters<typeof Stave>) {
    super(...options)
    const barline = new SystemStartBarline(Barline.type.NONE)
    this.modifiers[0] = barline.setStave(this)
  }
}

export type StavePlace = { x: number; y: number; width: number }

// How the barline after a measure is drawn. A thin double one stands before
// a new key.
function endBarline(
  score: Score,
  index: number,
): 'repeat' | 'final' | 'double' | 'single' {
  const meta = score.measures[index]
  const after = score.measures[index + 1]
  if (meta?.repeatEnd) return 'repeat'
  // The final barline stands at the Fine, wherever in the piece that is.
  if (!meta || !after || meta.fine) return 'final'
  return sameKey(after, meta) ? 'single' : 'double'
}

const END_BARLINES = {
  repeat: Barline.type.REPEAT_END,
  final: Barline.type.END,
  double: Barline.type.DOUBLE,
  single: Barline.type.SINGLE,
}

// Whether a measure is drawn with the sign that a repeat starts there. One
// that goes back to the very beginning has none.
function showsRepeatStart(score: Score, index: number): boolean {
  return index > 0 && score.measures[index]?.repeatStart === true
}

// A measure's tempo mark, if it has one: the name of the tempo, its number, or
// both.
function tempoMark(meta: MeasureMeta): StaveTempoOptions | undefined {
  const name = changeWords(meta) === undefined ? meta.tempoWords : undefined
  if (meta.tempo === undefined) return name ? { name } : undefined
  const { base, dots } = tempoBeatOf(meta)
  const perMinute = meta.tempo / quartersIn({ base, dots })
  const bpm = Math.round(perMinute * 10) / 10
  return { bpm, duration: base, dots, ...(name && { name }) }
}

// How far a tempo mark is drawn from the start of its measure, and the room
// between it and what stands over the next one.
const TEMPO_START = 10
const TEMPO_GAP = 12
// The note of the beat, which is as wide whatever its length, and its dot.
const BEAT = '\uECA5'
const BEAT_DOT = '\uECB7'
// Between one sign or word of a tempo mark and the next.
const TEMPO_SPACE = 3

// The width a measure needs so that its tempo mark is clear of what stands
// over the next one.
export function tempoRoom(meta: MeasureMeta): number {
  const tempo = tempoMark(meta)
  if (!tempo) return 0
  const { name, duration, dots = 0, bpm } = tempo
  const widthOf = (category: string, text: string) => {
    const written = new Element(category)
    written.setText(text)
    return written.getWidth() + TEMPO_SPACE
  }
  const glyphs = duration
    ? [BEAT, ...Array.from({ length: dots }, () => BEAT_DOT)]
    : []
  const texts = duration ? [...(name ? ['(', ')'] : []), '=', String(bpm)] : []
  return (
    TEMPO_START +
    (name ? widthOf('StaveTempo.name', name) : 0) +
    glyphs.reduce((sum, one) => sum + widthOf('StaveTempo.glyph', one), 0) +
    texts.reduce((sum, one) => sum + widthOf('StaveTempo', one), 0) +
    TEMPO_GAP
  )
}

// The stave of one measure of a staff, with its clef, signatures, barlines,
// and marks.
export function dressedStave(
  score: Score,
  slot: StaffSlot,
  index: number,
  place: StavePlace,
  options: {
    isSystemStart: boolean
    // The line the top of tempo marks and ending brackets sits on, for the
    // staff that carries them.
    marksLine?: number | undefined
    // The number printed at the start of the system, if one is.
    measureNumber?: number | undefined
    hasOctaveMarks: boolean
  },
): Stave {
  const { isSystemStart, marksLine, measureNumber, hasOctaveMarks } = options
  const meta = measureMetaAt(score, index)
  const before = score.measures[index - 1]
  const after = score.measures[index + 1]
  const { clef } = staffMeasureAt(score, { ...slot, measure: index })
  const nextClef = measuresOf(score, slot)[index + 1]?.clef
  const octaveMark = (of: Clef) =>
    hasOctaveMarks ? OCTAVE_MARK[of] : undefined
  const { x, y, width } = place
  const stave = new (isSystemStart ? SystemStartStave : Stave)(x, y, width, {
    clef: vexClef(clef),
  })
  if (isSystemStart) stave.addClef(vexClef(clef), 'default', octaveMark(clef))
  // A new clef is small and stands before the barline.
  if (nextClef && nextClef !== clef) {
    stave.addEndClef(vexClef(nextClef), 'small', octaveMark(nextClef))
  }
  if (isSystemStart) {
    if (meta.key.fifths !== 0) stave.addKeySignature(keyName(meta.key))
  } else if (before && !sameKey(meta, before)) {
    stave.addKeySignature(keyName(meta.key), keyName(before.key))
  }
  if (!sameTime(meta, before)) stave.addTimeSignature(timeName(meta))
  if (showsRepeatStart(score, index)) {
    stave.setBegBarType(Barline.type.REPEAT_BEGIN)
  }
  stave.setEndBarType(END_BARLINES[endBarline(score, index)])
  if (marksLine === undefined) return stave
  if (measureNumber !== undefined) stave.setMeasure(measureNumber)
  const marksTop = stave.getYForLine(marksLine)
  const tempo = tempoMark(meta)
  if (tempo) {
    stave.setTempo(tempo, marksTop + 1.6 * SPACE - stave.getYForTopText(1))
  }
  if (meta.ending) {
    const begins = !sameEnding(before, meta)
    // An ending the music goes on from is left open.
    const isClosed =
      !after || (meta.repeatEnd === true && !sameEnding(after, meta))
    const type = begins
      ? isClosed
        ? VoltaType.BEGIN_END
        : VoltaType.BEGIN
      : isClosed
        ? VoltaType.END
        : VoltaType.MID
    stave.setVoltaType(
      type,
      begins ? `${meta.ending.join(', ')}.` : '',
      marksTop - stave.getYForTopText(stave.getNumLines()),
    )
  }
  return stave
}

// The stave at the end of a line that warns of the key and time the next
// line starts in, or undefined when both go on. It has no barlines: it
// stands after the last one of its line.
export function warningStave(
  score: Score,
  slot: StaffSlot,
  next: number,
  place: StavePlace,
): Stave | undefined {
  const meta = score.measures[next]
  const before = score.measures[next - 1]
  if (!meta || !before) return undefined
  if (sameKey(meta, before) && sameTime(meta, before)) return undefined
  const { clef } = staffMeasureAt(score, { ...slot, measure: next })
  const stave = new Stave(place.x, place.y, place.width, {
    clef: vexClef(clef),
    leftBar: false,
    rightBar: false,
  })
  if (!sameKey(meta, before)) {
    stave.addKeySignature(keyName(meta.key), keyName(before.key))
  }
  if (!sameTime(meta, before)) stave.addTimeSignature(timeName(meta))
  return stave
}

const UNPLACED = { x: 0, y: 0, width: 400 }
const WARNING_PADDING = 6

// How much a line is narrower for the warning at its end, when `next` is
// the first measure of the line after it.
export function warningWidth(score: Score, next: number): number {
  const stave = warningStave(score, { part: 0, staff: 0 }, next, UNPLACED)
  return stave ? stave.getNoteStartX() + WARNING_PADDING : 0
}

// The room a measure needs beside its notes for the signs on its staves,
// but for those only a system's start has.
export function signsWidth(score: Score, index: number): number {
  const widths = staffSlots(score).map((slot) => {
    const stave = dressedStave(score, slot, index, UNPLACED, {
      isSystemStart: false,
      hasOctaveMarks: true,
    })
    return stave.getNoteStartX() + UNPLACED.width - stave.getNoteEndX()
  })
  return Math.max(0, ...widths)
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

const END_CONNECTORS = {
  repeat: 'boldDoubleRight',
  final: 'boldDoubleRight',
  double: 'thinDouble',
  single: 'singleRight',
} as const

// The lines that join staves: a line down the left of the whole system,
// a brace on a piano's two staves, and each barline carried across the
// staves of its part.
export function connect(
  ctx: RenderContext,
  parts: PartStaves[],
  score: Score,
  index: number,
  isSystemStart: boolean,
): void {
  const join = (staves: Stave[], type: StaveConnectorType, xShift = 0) => {
    const top = staves[0]
    const bottom = staves.at(-1)
    if (!top || !bottom || top === bottom) return
    const connector = new StaveConnector(top, bottom).setType(type)
    connector.setXShift(xShift).setContext(ctx).draw()
  }
  if (isSystemStart) {
    join(
      parts.flatMap((entry) => entry.staves),
      'singleLeft',
    )
  }
  for (const { part, staves } of parts) {
    if (isSystemStart && part.instrument === 'piano') join(staves, 'brace')
    const [top] = staves
    if (top && showsRepeatStart(score, index)) {
      // The sign may stand after a clef and signatures.
      const [barline] = top.getModifiers(
        StaveModifierPosition.BEGIN,
        Barline.CATEGORY,
      )
      const shift = (barline?.getX() ?? top.getX()) - top.getX()
      join(staves, 'boldDoubleLeft', shift)
    }
    join(staves, END_CONNECTORS[endBarline(score, index)])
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
