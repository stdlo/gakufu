// What the view knows of the measures of the score it shows: how each is
// drawn on lines of the page's width, what decides that, how wide each
// has to be, the number each is printed with, what runs into each from
// the measures before, and what a line puts before its first measure and
// after its last.

import {
  handOf,
  isRest,
  lineStarts,
  measureNumbers,
  octaveLinesKey,
  pickupAfter,
  type Score,
  type StaffMeasure,
} from '@gakufu/core'
import { leftBy } from './accidentals.ts'
import type { Line } from './breakLines.ts'
import { engraveMeasure, type EngravedMeasure } from './engraveMeasure.ts'
import {
  hasWords,
  ROW_LENGTHS,
  withStaves,
  withWordsInRows,
} from './fitWords.ts'
import { runningAlong } from './spans.ts'
import { systemStartWidth, warningWidth } from './stave.ts'
import { measureWidth } from './system.ts'

// The measures of each staff of a score as they sound, from the top staff
// down. An octave line is still to move the notes under it, which changes
// nothing that is read from these: their words, their hairpins and pedals,
// and which measures they are.
function soundingStaves(score: Score): StaffMeasure[][] {
  return score.parts.flatMap(({ staves }) =>
    staves.map(({ measures }) => measures),
  )
}

export function sameInputs(a: unknown[] | undefined, b: unknown[]): boolean {
  return (
    a !== undefined &&
    a.length === b.length &&
    a.every((value, index) => value === b[index])
  )
}

// For each measure of a score that says where its lines start, the measure that
// the next line starts with, or how many there are.
function lineEnds(score: Score): number[] | undefined {
  const starts = lineStarts(score)
  if (!starts) return undefined
  const isStart = new Set(starts)
  const ends: number[] = []
  let end = score.measures.length
  for (let index = end - 1; index >= 0; index -= 1) {
    ends[index] = end
    if (isStart.has(index)) end = index
  }
  return ends
}

type Widths = WeakMap<object, { inputs: unknown[]; width: number }>

// Everything that decides how measure `index` of a score is drawn: its
// notes on every staff, what the parts share about it, and its
// neighbours' signatures, clefs, and endings.
function inputsIn(score: Score, index: number): unknown[] {
  const before = score.measures[index - 1]
  const inputs: unknown[] = [
    score.measures[index],
    before,
    score.measures[index + 1],
    score.measures.length === index + 1,
    pickupAfter(score, index),
  ]
  for (const part of score.parts) {
    inputs.push(
      part.instrument,
      handOf(part, 0),
      part.showTab,
      part.tuning,
      part.capo,
      part.showFingerings,
      part.showNoteNames,
      part.recorder,
    )
    for (const staff of part.staves) {
      // A tie comes in from the measure before, and an accidental there is
      // recalled in this one. The notes are kept as they sound, so what an
      // octave line over them, or one that ends at the barline before,
      // changes about how they are written is told apart from them.
      const last = staff.measures[index - 1]
      inputs.push(
        staff.measures[index],
        last && before && leftBy(last, before.key),
        staff.measures[index + 1]?.clef,
        octaveLinesKey(staff, index),
        octaveLinesKey(staff, index - 1),
      )
    }
  }
  return inputs
}

// The measures of one score on lines of one width. An edit makes a new
// score out of mostly the same measures, so what was measured for the
// score before is handed on.
//
// A measure whose words are wider than a line is drawn with them in
// narrower rows. Which measures those are takes their widths, so the
// score as it is drawn is worked out from its first measure on, as far as
// it is asked for, and a long score is not measured whole to show its
// start.
export class Measures {
  // The score as it is written.
  readonly score: Score
  // The width the measures of a line share, in drawing units.
  readonly lineWidth: number
  // Each measure's width as it is written, kept while everything that
  // decides it is the same objects. It is kept under the measure's own
  // notes, so measures that only moved along the score keep theirs.
  private readonly widths: Widths
  // The same for a measure that is drawn in narrower rows, or after one
  // that is, under its notes as they are drawn.
  private readonly fittedWidths: Widths
  // The staves of a measure as they are drawn on a line too narrow for
  // their words, kept in the same way.
  private readonly narrowed: WeakMap<
    object,
    { inputs: unknown[]; staves: StaffMeasure[] }
  >
  private readonly startWidths: Map<number, number>
  private readonly warningWidths: Map<string, number>
  // The measures of each staff as they sound, their words not yet in
  // rows, from the top staff down.
  private readonly staves: StaffMeasure[][]
  // What has been worked out for this score's measures, by their index:
  // what decides each one's drawing as it is written and as it is drawn,
  // the widths known so far, and the numbers they are printed with.
  private readonly ownInputs: unknown[][] = []
  private readonly inputs: unknown[][] = []
  private readonly known: number[] = []
  private readonly numbers: number[]
  private end: number | undefined
  // The measures engraved to measure them and not laid out yet, each with what
  // decided its drawing. They have the small 8 of an octave clef.
  private readonly engraved = new Map<
    number,
    { inputs: unknown[]; engraved: EngravedMeasure }
  >()
  // For each measure, the one that the line after its own is to start with,
  // where the score says so.
  private readonly lineEnds: number[] | undefined
  // The score as it is drawn, which is so far as it is written but for
  // these staves of its first `fitted` measures.
  private drawn: Score
  private fitted = 0
  private readonly changed = new Map<number, StaffMeasure[]>()
  // What runs into the measures up to the last one asked about.
  private readonly running: string[] = []
  private readonly runs: Generator<string, void>

  constructor(score: Score, lineWidth: number, before?: Measures) {
    this.score = score
    this.lineWidth = lineWidth
    this.drawn = score
    this.widths = before?.widths ?? new WeakMap()
    this.fittedWidths = before?.fittedWidths ?? new WeakMap()
    this.narrowed = before?.narrowed ?? new WeakMap()
    this.startWidths = before?.startWidths ?? new Map()
    this.warningWidths = before?.warningWidths ?? new Map()
    this.numbers = measureNumbers(score.measures)
    this.lineEnds = lineEnds(score)
    this.staves = soundingStaves(score)
    this.runs = runningAlong(this.staves.length, this.count, (index) =>
      soundingStaves(this.drawn).map((measures) => measures[index]),
    )
  }

  get count(): number {
    return this.score.measures.length
  }

  // The number a measure is printed with.
  number(index: number): number | undefined {
    return this.numbers[index]
  }

  // The measure that the line after one that starts at `first` is to start
  // with, or how many there are for the last line. Undefined where a line holds
  // as many as fit.
  lineEnd(first: number): number | undefined {
    return this.lineEnds?.[first]
  }

  // The line that the score wants to start at `first`, if it wants one there.
  wantedLine(first: number): Line | undefined {
    const end = this.lineEnd(first)
    const isStart = first === 0 || this.lineEnd(first - 1) === first
    return end !== undefined && isStart
      ? { first, count: end - first }
      : undefined
  }

  // Every line as the score wants it, or none where a line holds as many as
  // fit.
  wantedLines(): Line[] {
    return (this.lineEnds ?? []).flatMap(
      (_, first) => this.wantedLine(first) ?? [],
    )
  }

  // The score as it is drawn on lines this wide: itself, but for measures
  // of words that are wider than a line. Only the measures before `end`
  // are sure to be as they are drawn, which is all that a line that ends
  // there reads.
  drawnTo(end: number): Score {
    this.fitTo(end, true)
    return this.drawn
  }

  // The hairpins and pedals that run into a measure from those before it,
  // as a text. A system that starts with the measure has room for them and
  // draws them on.
  runningInto(index: number): string | undefined {
    this.fitTo(index, true)
    while (this.running.length <= index) {
      const { value } = this.runs.next()
      if (value === undefined) break
      this.running.push(value)
    }
    return this.running[index]
  }

  // What is drawn on each staff in the measure before `index`. A line that
  // starts there draws on what leads in from its last notes.
  drawnBefore(index: number): (StaffMeasure | undefined)[] {
    this.fitTo(index, true)
    return soundingStaves(this.drawn).map((measures) => measures[index - 1])
  }

  // Everything that decides how measure `index` is drawn.
  inputsOf(index: number): unknown[] {
    this.fitTo(index + 1, true)
    return this.drawnInputs(index)
  }

  private ownInputsOf(index: number): unknown[] {
    return (this.ownInputs[index] ??= inputsIn(this.score, index))
  }

  // Whether a measure that is fitted is drawn as it is written, after one
  // that is too.
  private isOwn(index: number): boolean {
    return !this.changed.has(index) && !this.changed.has(index - 1)
  }

  // What decides the drawing of a measure that is fitted.
  private drawnInputs(index: number): unknown[] {
    return (this.inputs[index] ??= this.isOwn(index)
      ? this.ownInputsOf(index)
      : inputsIn(this.drawn, index))
  }

  // One past the last measure with a note in it. Those from there on are still
  // to be written.
  get writtenEnd(): number {
    return (this.end ??=
      1 + this.score.measures.findLastIndex((_, index) => this.hasNote(index)))
  }

  hasNote(index: number): boolean {
    return this.staves.some((measures) =>
      measures[index]?.voices.some(({ events }) =>
        events.some((event) => !isRest(event)),
      ),
    )
  }

  // Measures the width of a measure of a score, whose drawing `inputs` decide.
  private measure(score: Score, index: number, inputs: unknown[]): number {
    const engraved = engraveMeasure(score, index, true)
    this.engraved.set(index, { inputs, engraved })
    return measureWidth(score, index, engraved)
  }

  // A measure engraved and measured, and still to be laid out.
  engravedAt(index: number): EngravedMeasure {
    const inputs = this.inputsOf(index)
    if (this.engraved.get(index)?.inputs !== inputs) {
      this.measure(this.drawn, index, inputs)
    }
    const kept = this.engraved.get(index)
    if (!kept) throw new RangeError(`No measure ${index}`)
    return kept.engraved
  }

  // A measure as it was engraved to measure it, where it was just now and is
  // drawn so. It can be laid out once, so it is given once.
  takeEngraved(
    index: number,
    hasOctaveMarks: boolean,
  ): EngravedMeasure | undefined {
    const kept = this.engraved.get(index)
    this.engraved.delete(index)
    const isDrawnSo = hasOctaveMarks && kept?.inputs === this.inputsOf(index)
    return isDrawnSo ? kept?.engraved : undefined
  }

  // A measure's width as it is written, or undefined where it is not
  // known and may not be measured.
  private ownWidth(index: number, mayMeasure: true): number
  private ownWidth(index: number, mayMeasure: boolean): number | undefined
  private ownWidth(index: number, mayMeasure: boolean): number | undefined {
    const inputs = this.ownInputsOf(index)
    const notes = this.staves[0]?.[index]
    const kept = notes && this.widths.get(notes)
    if (kept && sameInputs(kept.inputs, inputs)) return kept.width
    if (!mayMeasure) return undefined
    const width = this.measure(this.score, index, inputs)
    if (notes) this.widths.set(notes, { inputs, width })
    return width
  }

  // A measure's staves with their words in rows short enough for a line
  // that has it alone, or in the shortest there are.
  private inRows(index: number, room: number): StaffMeasure[] {
    const own = this.staves.flatMap((measures) => measures[index] ?? [])
    // One event alone may be as close as its words allow. Several keep the
    // ease, which the notes share by their lengths: it parts the words of
    // long notes by more than the least gap.
    const fits = (staves: StaffMeasure[]) => {
      const isOne = staves.every(({ voices }) =>
        voices.every(({ events }) => events.length <= 1),
      )
      const tried = withStaves(this.score, new Map([[index, staves]]))
      const engraved = engraveMeasure(tried, index, true)
      const ease = isOne ? 1 : undefined
      return measureWidth(tried, index, engraved, ease) <= room
    }
    const ways = ROW_LENGTHS.map((longest) =>
      own.map((measure) => withWordsInRows(measure, longest)),
    )
    return [own, ...ways].find(fits) ?? ways.at(-1) ?? own
  }

  // The staves a measure is drawn with where its words are wider than a
  // line, `own` where it is drawn as written, and undefined where telling
  // takes a width that is not known and may not be measured.
  private fittedAt(
    index: number,
    mayMeasure: boolean,
  ): StaffMeasure[] | 'own' | undefined {
    const isSung = this.staves.some((measures) => {
      const measure = measures[index]
      return measure !== undefined && hasWords(measure)
    })
    if (!isSung) return 'own'
    const width = this.ownWidth(index, mayMeasure)
    if (width === undefined) return undefined
    const room =
      this.lineWidth - this.startWidth(index) - this.warningWidth(index + 1)
    if (width <= room) return 'own'
    const inputs = [room, ...this.ownInputsOf(index)]
    const first = this.staves[0]?.[index]
    const kept = first && this.narrowed.get(first)
    if (kept && sameInputs(kept.inputs, inputs)) return kept.staves
    if (!mayMeasure) return undefined
    const staves = this.inRows(index, room)
    if (first) this.narrowed.set(first, { inputs, staves })
    return staves
  }

  // Fits the words of the measures before `end` to the line, those that
  // are not fitted yet, and says whether it got that far: without
  // `mayMeasure` it stops at a measure whose width is not known.
  private fitTo(end: number, mayMeasure: boolean): boolean {
    const last = Math.min(end, this.count)
    let isChanged = false
    while (this.fitted < last) {
      const staves = this.fittedAt(this.fitted, mayMeasure)
      if (staves === undefined) break
      if (staves !== 'own') {
        this.changed.set(this.fitted, staves)
        isChanged = true
      }
      this.fitted += 1
    }
    if (isChanged) this.drawn = withStaves(this.score, this.changed)
    return this.fitted >= last
  }

  // A measure's width as it is drawn, or undefined where it is not known
  // and may not be measured.
  private width(index: number, mayMeasure: true): number
  private width(index: number, mayMeasure: boolean): number | undefined
  private width(index: number, mayMeasure: boolean): number | undefined {
    const known = this.known[index]
    if (known !== undefined) return known
    if (!this.fitTo(index + 1, mayMeasure)) return undefined
    const width = this.isOwn(index)
      ? this.ownWidth(index, mayMeasure)
      : this.fittedWidth(index, mayMeasure)
    if (width !== undefined) this.known[index] = width
    return width
  }

  // The width of a measure that is drawn in narrower rows, or after one
  // that is.
  private fittedWidth(index: number, mayMeasure: boolean): number | undefined {
    const inputs = this.drawnInputs(index)
    const notes = this.drawn.parts[0]?.staves[0]?.measures[index]
    const kept = notes && this.fittedWidths.get(notes)
    if (kept && sameInputs(kept.inputs, inputs)) return kept.width
    if (!mayMeasure) return undefined
    const width = this.measure(this.drawn, index, inputs)
    if (notes) this.fittedWidths.set(notes, { inputs, width })
    return width
  }

  // A measure's width as it is written, whatever the width of a line, or
  // undefined where it is not known and may not be measured.
  writtenWidth(index: number, mayMeasure: boolean): number | undefined {
    return this.ownWidth(index, mayMeasure)
  }

  // A measure's width if it is known without measuring it.
  knownWidth(index: number): number | undefined {
    return this.width(index, false)
  }

  // A measure's width, measured now if it is not known.
  widthOf(index: number): number {
    return this.width(index, true)
  }

  // What a system that starts at a measure puts before it, which depends
  // on how many sharps or flats its key has.
  startWidth(first: number): number {
    const key = this.score.measures[first]?.key ?? { fifths: 0, mode: 'major' }
    const kept = this.startWidths.get(key.fifths)
    if (kept !== undefined) return kept
    const width = systemStartWidth(key)
    this.startWidths.set(key.fifths, width)
    return width
  }

  // What a line that ends before measure `next` puts after its last one,
  // which depends on the keys and times on either side.
  warningWidth(next: number): number {
    const { score } = this
    const before = score.measures[next - 1]
    const after = score.measures[next]
    if (!before || !after) return 0
    const change = [before, after]
      .map(({ key, time }) => `${key.fifths} ${time.beats}/${time.beatType}`)
      .join()
    const kept = this.warningWidths.get(change)
    if (kept !== undefined) return kept
    const width = warningWidth(score, next)
    this.warningWidths.set(change, width)
    return width
  }
}
