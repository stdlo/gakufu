// One measure of one staff as VexFlow objects, ready to be formatted and
// drawn. VexFlow objects can be formatted and drawn only once, so these
// are built afresh for every measuring and every drawing.

import {
  measureMetaAt,
  midiNumber,
  staffMeasureAt,
  staffLine,
  tabPositions,
  voicesIn,
  type Clef,
  type DurationBase,
  type Event,
  type KeySignature,
  type MeasureMeta,
  type Score,
  type StaffMeasure,
  type Voice as ScoreVoice,
} from '@gakufu/core'
import {
  Accidental as AccidentalSign,
  Articulation,
  Beam,
  BoundingBox,
  Dot,
  Fraction,
  GhostNote,
  Modifier,
  StaveNote,
  Stem,
  StringNumber,
  TabNote,
  TextDynamics,
  TextNote,
  Voice,
  type Note,
} from 'vexflow/bravura'
import { accidentalsOf, type Accidental } from './accidentals.ts'
import { withAccidentalSigns } from './accidentalSigns.ts'
import { beamRuns } from './beams.ts'
import { widthUnder } from './learnerRows.ts'
import { FINGER_HEIGHT, FINGER_SIZE } from './markRoom.ts'
import type { Syllable } from './lyrics.ts'
import { SPACE } from './rows.ts'
import { partOf, tabTuning, type StaffSlot } from './staff.ts'
import {
  bracketSide,
  tupletRuns,
  tuplets,
  type StaffTuplet,
  type TupletRun,
} from './tuplets.ts'
import { underNotes, type UnderNote } from './underNotes.ts'

const DURATION = {
  whole: 'w',
  half: 'h',
  quarter: 'q',
  eighth: '8',
  '16th': '16',
  '32nd': '32',
  '64th': '64',
} as const

const ACCIDENTAL = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' }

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

const ARTICULATION = {
  staccato: 'a.',
  accent: 'a>',
  tenuto: 'a-',
  marcato: 'a^',
} as const

// The room a fretting finger's number takes beside its head, and how far
// it is moved toward the head from where a circled string number stands.
const FRETTING_FINGER_WIDTH = 12
const FRETTING_FINGER_SHIFT = 4

// VexFlow names a key signature by its major key.
export function keyName(key: KeySignature): string {
  return KEY_NAMES[key.fifths + 7] ?? 'C'
}

// An octave clef is drawn as a treble clef, with or without its 8.
export function vexClef(clef: Clef): 'treble' | 'bass' {
  return clef === 'bass' ? 'bass' : 'treble'
}

// Where a rest sits: on the middle of the staff, a whole rest hanging from
// the line above, or with two voices, above the middle for the first and
// below it for the second.
function restKey(
  clef: Clef,
  base: DurationBase,
  voice: number,
  voices: number,
): string {
  const treble = clef !== 'bass'
  if (voices < 2 && base === 'whole') return treble ? 'd/5' : 'f/3'
  if (voices < 2) return treble ? 'b/4' : 'd/3'
  if (voice === 0) return treble ? 'f/5' : 'a/3'
  return treble ? 'e/4' : 'g/2'
}

// The staff lines the text of one staff sits on: 0 is the top line, 4
// the bottom, and smaller is higher.
export type TextRows = {
  // A guitar's tuning and capo.
  setup: number
  chordSymbols: number
  // The top of tempo marks and ending brackets.
  marks: number
  dynamics: number
  // The line of the first verse; each further verse is `verseStep` lower.
  lyrics: number
  verseStep: number
  // The line of the first name of a chord's notes, and the top of the
  // recorder fingerings.
  noteNames: number
  fingerings: number
}

export function lyricLine(rows: TextRows, verse: number): number {
  return rows.lyrics + (verse - 1) * rows.verseStep
}

// VexFlow draws a text note three lines above the line it is given.
const TEXT_LINE_OFFSET = 3

export type EngravedStaff = {
  noteVoices: Voice[]
  // The drawn note of each event of each voice of the measure. A measure
  // of nothing but rests is drawn as one centred rest and has none here.
  notes: StaveNote[][]
  // That one centred rest.
  measureRest: StaveNote | undefined
  tabVoices: Voice[]
  textVoices: Voice[]
  // The syllables drawn under each event of each voice.
  syllables: Syllable[][][]
  under: UnderNote[]
  beams: Beam[]
  tuplets: StaffTuplet[]
  isMeasureRest: boolean
}

// VexFlow breaks beams at every stretch of this length, longer than any
// measure's run of notes: where beams break is decided in `beams.ts`.
const ONE_BEAM = new Fraction(1000, 1)

function softVoice(meta: MeasureMeta, notes: Note[]): Voice {
  return new Voice({
    numBeats: meta.time.beats,
    beatValue: meta.time.beatType,
  })
    .setMode(Voice.Mode.SOFT)
    .addTickables(notes)
}

function struct(event: Event) {
  return {
    duration: DURATION[event.duration.base],
    dots: event.duration.dots,
  }
}

function staveNote(
  event: Event,
  clef: Clef,
  voice: number,
  voices: number,
): StaveNote {
  const isRest = event.notes.length === 0
  // An octave clef draws its notes an octave from where they sound.
  const octaveUp = clef === 'treble8vb' ? 1 : clef === 'treble8va' ? -1 : 0
  const sounding = event.notes.toSorted((a, b) => midiNumber(a) - midiNumber(b))
  const note = new StaveNote({
    ...struct(event),
    duration: DURATION[event.duration.base] + (isRest ? 'r' : ''),
    keys: isRest
      ? [restKey(clef, event.duration.base, voice, voices)]
      : sounding.map(
          (pitch) =>
            pitch.step.toLowerCase() +
            ACCIDENTAL[pitch.alter] +
            '/' +
            (pitch.octave + octaveUp),
        ),
    clef: vexClef(clef),
    ...(voices > 1
      ? { stemDirection: voice === 0 ? Stem.UP : Stem.DOWN }
      : { autoStem: true }),
  })
  for (let dot = 0; dot < event.duration.dots; dot += 1) {
    Dot.buildAndAttach([note], { all: true })
  }
  return note
}

// The articulations of a drawn note, on the side of its heads.
function addArticulations(note: StaveNote, event: Event): void {
  for (const articulation of event.articulations ?? []) {
    note.addModifier(
      new Articulation(ARTICULATION[articulation]).setPosition(
        note.getStemDirection() === Stem.UP
          ? Modifier.Position.BELOW
          : Modifier.Position.ABOVE,
      ),
    )
  }
}

// A voice of text that keeps time with a voice of notes: one text note
// under (or over) each event that has text, and an invisible note for
// each that has none, so the formatter leaves room for the words.
function textVoice(
  meta: MeasureMeta,
  events: Event[],
  make: (event: Event, index: number) => Note | undefined,
): Voice | undefined {
  let any = false
  const notes = events.map((event, index) => {
    const made = make(event, index)
    if (made) any = true
    return made ?? new GhostNote(struct(event))
  })
  if (!any) return undefined
  tuplets(notes, tupletRuns(events))
  return softVoice(meta, notes)
}

// A measure of nothing but rests in one voice is drawn as one centred whole
// rest, whatever its time and the text over or under it.
function isMeasureRest(measure: StaffMeasure): boolean {
  const sounding = measure.voices.filter((voice) => voice.events.length > 0)
  const only = sounding[0]
  return (
    sounding.length === 1 &&
    only !== undefined &&
    only.events.every((event) => event.notes.length === 0)
  )
}

function measureRest(clef: Clef): StaveNote {
  return new StaveNote({
    keys: [restKey(clef, 'whole', 0, 1)],
    duration: 'wr',
    clef: vexClef(clef),
    alignCenter: true,
  })
}

function tabVoice(
  meta: MeasureMeta,
  voice: ScoreVoice,
  runs: TupletRun[],
  tuning: number[],
  capo: number | undefined,
): Voice {
  const notes = voice.events.map((event) => {
    const positions = tabPositions(event.notes, tuning, capo)
      .filter((position) => position !== undefined)
      .map((position) => ({ str: position.string, fret: position.fret }))
    return positions.length > 0
      ? new TabNote({ ...struct(event), positions })
      : new GhostNote(struct(event))
  })
  tuplets(notes, runs)
  return softVoice(meta, notes)
}

// A voice of invisible notes that keep the room what stands under a voice's
// notes needs, so no two of them meet.
function roomVoice(
  meta: MeasureMeta,
  events: Event[],
  runs: TupletRun[],
  under: UnderNote[],
): Voice {
  const notes = events.map((event, index) => {
    const own = under.find((entry) => entry.event === index)
    return new GhostNote(struct(event)).setWidth(own ? widthUnder(own) : 0)
  })
  tuplets(notes, runs)
  return softVoice(meta, notes)
}

// The index of each note of an event among its noteheads, lowest first,
// which is how VexFlow numbers them.
export function headIndexes(event: Event): number[] {
  const order = event.notes
    .map((note, index) => ({ midi: midiNumber(note), index }))
    .toSorted((a, b) => a.midi - b.midi)
  const indexes: number[] = []
  order.forEach((entry, head) => {
    indexes[entry.index] = head
  })
  return indexes
}

// The signs before the heads of a drawn note. VexFlow numbers the heads
// from the lowest up.
function addAccidentals(
  drawn: StaveNote,
  event: Event,
  accidentals: Accidental[],
): void {
  const heads = headIndexes(event)
  event.notes.forEach(({ alter }, index) => {
    const accidental = accidentals[index]
    if (!accidental) return
    const sign = new AccidentalSign(ACCIDENTAL[alter] || 'n')
    if (accidental === 'courtesy') sign.setAsCautionary()
    drawn.addModifier(sign, heads[index])
  })
}

// Where a column of signs stands that are each to be level with a line of the
// staff, in half spaces. Those closer than `apart` are moved up and down
// by the least that parts them, about the middle of their lines.
function spreadOver(lines: number[], apart: number): number[] {
  const downward: number[] = []
  for (const line of lines) {
    downward.push(Math.max(line, (downward.at(-1) ?? -Infinity) + apart))
  }
  const upward: number[] = []
  for (const line of lines.toReversed()) {
    upward.unshift(Math.min(line, (upward[0] ?? Infinity) - apart))
  }
  return downward.map((line, index) => (line + (upward[index] ?? line)) / 2)
}

// A fretting finger's number, drawn in a group of its own so that it can
// be told on the page from the head it is drawn with.
class FrettingFinger extends StringNumber {
  override draw(): void {
    const ctx = this.checkContext()
    ctx.openGroup('fretting-finger')
    super.draw()
    ctx.closeGroup()
  }

  // VexFlow leaves a string's number at the corner of the page as far as
  // boxes go, and a note's box is stretched to its modifiers'. This one is
  // on its head, so that a note is as wide with a finger as without.
  override getBoundingBox(): BoundingBox {
    const note = this.checkAttachedNote()
    const y = note.getYs()[this.checkIndex()]
    return new BoundingBox(note.getAbsoluteX(), y ?? 0, 0, 0)
  }
}

// A guitar's fretting fingers, each to the left of the head it stops and of
// any sign before that head. They stand in one straight column, so the
// numbers of heads a second apart are not quite level with them. VexFlow's
// own modifier for a fretting finger stands between the sign and the head,
// which parts the sign from its note, so the number is its modifier for a
// string's number, which keeps outside the signs, drawn without its circle.
function addFrettingFingers(drawn: StaveNote, event: Event, clef: Clef): void {
  const heads = headIndexes(event)
  const fingered = event.notes
    .map((note, index) => ({
      finger: note.finger,
      line: staffLine(clef, note),
      head: heads[index] ?? 0,
    }))
    .filter(({ finger }) => finger !== undefined)
    .toSorted((a, b) => a.line - b.line || b.head - a.head)
  const places = spreadOver(
    fingered.map(({ line }) => line),
    2 * FINGER_HEIGHT,
  )
  fingered.forEach(({ finger, line, head }, index) => {
    const number = new FrettingFinger(String(finger))
      .setDrawCircle(false)
      .setPosition(Modifier.Position.LEFT)
      .setOffsetX(FRETTING_FINGER_SHIFT)
      .setOffsetY((((places[index] ?? line) - line) * SPACE) / 2)
    number.setFont(undefined, FINGER_SIZE, 'normal')
    number.setWidth(FRETTING_FINGER_WIDTH)
    drawn.addModifier(number, head)
  })
}

// Adds the text over and under one voice: chord symbols, dynamics, and
// lyrics.
function addText(
  engraved: EngravedStaff,
  measure: StaffMeasure,
  voice: number,
  meta: MeasureMeta,
  rows: TextRows,
): void {
  const events = measure.voices[voice]?.events ?? []
  const chordSymbols = textVoice(meta, events, (event) =>
    event.chordSymbol
      ? new TextNote({
          ...struct(event),
          text: withAccidentalSigns(event.chordSymbol),
        })
          .setLine(rows.chordSymbols + TEXT_LINE_OFFSET)
          .setJustification(TextNote.Justification.LEFT)
      : undefined,
  )
  const dynamics = textVoice(meta, events, (event) =>
    event.dynamic
      ? new TextDynamics({ ...struct(event), text: event.dynamic }).setLine(
          rows.dynamics + TEXT_LINE_OFFSET,
        )
      : undefined,
  )
  const verses = new Set(
    events.flatMap((event) => (event.lyrics ?? []).map((l) => l.verse)),
  )
  const lyrics = [...verses].map((verse) =>
    textVoice(meta, events, (event, index) => {
      const lyric = event.lyrics?.find((l) => l.verse === verse)
      if (!lyric) return undefined
      const line = lyricLine(rows, verse)
      const note = new TextNote({ ...struct(event), text: lyric.text })
        .setLine(line + TEXT_LINE_OFFSET)
        .setJustification(TextNote.Justification.CENTER)
      engraved.syllables[voice]?.[index]?.push({
        note,
        verse,
        line,
        text: lyric.text,
        hyphenAfter: lyric.hyphenAfter === true,
      })
      return note
    }),
  )
  for (const text of [chordSymbols, dynamics, ...lyrics]) {
    if (text) engraved.textVoices.push(text)
  }
}

export function engraveStaff(
  score: Score,
  slot: StaffSlot,
  index: number,
  rows: TextRows,
): EngravedStaff {
  const measure = staffMeasureAt(score, { ...slot, measure: index })
  const meta = measureMetaAt(score, index)
  const { capo, instrument } = partOf(score, slot)
  const tuning = tabTuning(score, slot)
  const engraved: EngravedStaff = {
    noteVoices: [],
    notes: measure.voices.map(() => []),
    measureRest: undefined,
    tabVoices: [],
    textVoices: [],
    syllables: measure.voices.map(({ events }) => events.map(() => [])),
    under: underNotes(score, slot, index),
    beams: [],
    tuplets: [],
    isMeasureRest: isMeasureRest(measure),
  }
  if (engraved.isMeasureRest) {
    engraved.measureRest = measureRest(measure.clef)
    engraved.noteVoices.push(softVoice(meta, [engraved.measureRest]))
    measure.voices.forEach((_, voice) => {
      addText(engraved, measure, voice, meta, rows)
    })
    return engraved
  }
  const sounding = voicesIn(measure)
  const accidentals = accidentalsOf(score, slot, index, meta.key)
  measure.voices.forEach((scoreVoice, voiceIndex) => {
    const { events } = scoreVoice
    if (events.length === 0) return
    const runs = tupletRuns(events)
    const notes = events.map((event, e) => {
      const note = staveNote(event, measure.clef, voiceIndex, sounding)
      addAccidentals(note, event, accidentals[voiceIndex]?.[e] ?? [])
      if (instrument === 'guitar') {
        addFrettingFingers(note, event, measure.clef)
      }
      return note
    })
    engraved.tuplets.push(
      ...tuplets(notes, runs, bracketSide(voiceIndex, sounding)),
    )
    engraved.beams.push(
      ...beamRuns(scoreVoice, meta.time).flatMap(({ from, to }) =>
        Beam.generateBeams(notes.slice(from, to), {
          groups: [ONE_BEAM],
          ...(sounding > 1
            ? { stemDirection: voiceIndex === 0 ? Stem.UP : Stem.DOWN }
            : {}),
        }),
      ),
    )
    // A beam may have turned a stem, so these come after it.
    events.forEach((event, e) => {
      const note = notes[e]
      if (note) addArticulations(note, event)
    })
    engraved.noteVoices.push(softVoice(meta, notes))
    engraved.notes[voiceIndex] = notes
    if (tuning) {
      engraved.tabVoices.push(tabVoice(meta, scoreVoice, runs, tuning, capo))
    }
    const under = engraved.under.filter(({ voice }) => voice === voiceIndex)
    if (under.length > 0) {
      engraved.textVoices.push(roomVoice(meta, events, runs, under))
    }
    addText(engraved, measure, voiceIndex, meta, rows)
  })
  return engraved
}
