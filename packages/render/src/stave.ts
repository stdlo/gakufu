// What a stave carries besides its notes: clef, signatures, barlines,
// marks, and the lines that join it to the staves around it.

import {
  measureMetaAt,
  quartersIn,
  staffMeasureAt,
  tempoBeatOf,
  type KeySignature,
  type MeasureMeta,
  type Instrument,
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
  Volta,
  VoltaType,
  type RenderContext,
  type StaveConnectorType,
  type StaveModifier,
  type StaveTempoOptions,
} from 'vexflow/bravura'
import { changeWords } from './signWords.ts'
import { measuresOf, staffSlots, type StaffSlot } from './staff.ts'
import { lastShownClef, octaveMark, vexClef } from './clefs.ts'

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

// The stave of one measure of a staff.
export class MeasureStave extends Stave {
  // Draws a mark over the stave, from `x` on or else where VexFlow has it.
  // VexFlow places it by the stave's own marks, itself among them, but would
  // draw it again whenever it draws the stave.
  drawOver(ctx: RenderContext, mark: StaveModifier, x?: number): void {
    this.modifiers.push(mark)
    if (x !== undefined) {
      const from = this.x + this.getModifierXShift(mark.getPosition())
      mark.setXShift(x - from)
    }
    this.setContext(ctx)
    mark.setStave(this).setContext(ctx).drawWithStyle()
    this.modifiers.pop()
  }
}

// The barline at the start of a system. A repeat sign stands after the clef
// there, and VexFlow would draw a line at the left edge too, which a single
// staff has none of.
class SystemStartBarline extends Barline {
  override drawVerticalBar(): void {}
}

class SystemStartStave extends MeasureStave {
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

export function hasTempo(meta: MeasureMeta): boolean {
  return tempoMark(meta) !== undefined
}

// Draws a measure's tempo mark, if it has one, on a line of its stave: over
// the time signature, where the stave shows one.
export function drawTempo(
  ctx: RenderContext,
  stave: MeasureStave,
  meta: MeasureMeta,
  line: number,
): void {
  const mark = tempoMark(meta)
  if (!mark) return
  const y = stave.getYForLine(line) - stave.getYForTopText(1)
  const [time] = stave.getModifiers(
    StaveModifierPosition.BEGIN,
    TimeSignature.CATEGORY,
  )
  const tempo = new StaveTempo(mark, stave.getX(), y)
  stave.drawOver(ctx, tempo, time?.getX())
}

export function hasEnding(meta: MeasureMeta): boolean {
  return meta.ending !== undefined
}

// Draws the bracket of the ending a measure is in, if it is in one, with its
// top on a line of the measure's stave.
export function drawEnding(
  ctx: RenderContext,
  stave: MeasureStave,
  score: Score,
  index: number,
  line: number,
): void {
  const meta = measureMetaAt(score, index)
  const after = score.measures[index + 1]
  if (!meta.ending) return
  const begins = !sameEnding(score.measures[index - 1], meta)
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
  const label = begins ? `${meta.ending.join(', ')}.` : ''
  const y = stave.getYForLine(line) - stave.getYForTopText(stave.getNumLines())
  stave.drawOver(ctx, new Volta(type, label, stave.getX(), y))
}

// The stave of one measure of a staff, with its clef, signatures, and
// barlines.
export function dressedStave(
  score: Score,
  slot: StaffSlot,
  index: number,
  place: StavePlace,
  options: {
    isSystemStart: boolean
    // The number printed at the start of the system, if one is.
    measureNumber?: number | undefined
    hasOctaveMarks: boolean
  },
): MeasureStave {
  const { isSystemStart, measureNumber, hasOctaveMarks } = options
  const meta = measureMetaAt(score, index)
  const before = score.measures[index - 1]
  const measure = staffMeasureAt(score, { ...slot, measure: index })
  const { clef } = measure
  const nextClef = measuresOf(score, slot)[index + 1]?.clef
  const { x, y, width } = place
  const stave = new (isSystemStart ? SystemStartStave : MeasureStave)(
    x,
    y,
    width,
    {
      clef: vexClef(clef),
    },
  )
  if (isSystemStart) {
    stave.addClef(vexClef(clef), 'default', octaveMark(clef, hasOctaveMarks))
  }
  // A new clef is small and stands before the barline.
  if (nextClef && nextClef !== lastShownClef(measure)) {
    stave.addEndClef(
      vexClef(nextClef),
      'small',
      octaveMark(nextClef, hasOctaveMarks),
    )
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
  if (measureNumber !== undefined) stave.setMeasure(measureNumber)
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

export type PartStaves = { instrument: Instrument; staves: Stave[] }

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
  for (const { instrument, staves } of parts) {
    if (isSystemStart && instrument === 'piano') join(staves, 'brace')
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
