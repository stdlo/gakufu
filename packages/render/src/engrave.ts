// One measure of one staff as VexFlow objects, ready to be formatted and
// drawn. VexFlow objects can be formatted and drawn only once, so these
// are built afresh for every measuring and every drawing.

import {
  BEAMS,
  clefsOfEvents,
  measureMetaAt,
  neckPlaces,
  staffMeasureAt,
  tremoloEnds,
  voicesIn,
  type Event,
  type MeasureMeta,
  type Neck,
  type Score,
  type StaffMeasure,
  type Voice as ScoreVoice,
} from '@gakufu/core'
import {
  Beam,
  Fraction,
  GhostNote,
  Stem,
  TabNote,
  TextDynamics,
  TextNote,
  Voice,
  type AlternatingTremolo,
  type Note,
  type StaveNote,
} from 'vexflow/bravura'
import { accidentalsOf } from './accidentals.ts'
import { withAccidentalSigns } from './accidentalSigns.ts'
import { beamOver, beamRuns } from './beams.ts'
import { addBend } from './bends.ts'
import { addClefChanges } from './clefs.ts'
import { addArpeggio, tremolosBetween, type Struck } from './figures.ts'
import { addFrettingFingers } from './frettingFingers.ts'
import { addGraceFrets, addGraceNotes } from './graceNotes.ts'
import { widthUnder } from './learnerRows.ts'
import { addParentheses, enlargeHeads } from './heads.ts'
import { lyricRows, type Syllable } from './lyrics.ts'
import { VERSE_STEP } from './rows.ts'
import { roomOfWords } from './noteWords.ts'
import { addShortSlides } from './shortSlides.ts'
import { SpacedText } from './spacedText.ts'
import { measuresOf, partOf, tabTuning, type StaffSlot } from './staff.ts'
import {
  addAccidentals,
  addArticulations,
  headIndexes,
  measureRest,
  staveNote,
  struct,
} from './staveNote.ts'
import {
  bracketSide,
  tupletRuns,
  tuplets,
  type StaffTuplet,
  type TupletRun,
} from './tuplets.ts'
import { underNotes, type UnderNote } from './underNotes.ts'

// The staff lines the text of one staff sits on: 0 is the top line, 4
// the bottom, and smaller is higher.
export type TextRows = {
  // A guitar's tuning and capo.
  setup: number
  // The rows of words at the notes that are nearest the staff, over it and
  // under it.
  wordsAbove: number
  wordsBelow: number
  chordSymbols: number
  // The top of tempo marks and ending brackets.
  marks: number
  // The line that the signs and words of jumps, and "rit." and the like,
  // are written on.
  signs: number
  // The line dynamics are written on, which hairpins run half a space
  // over.
  dynamics: number
  // The pedal's line.
  pedal: number
  // The line of the first row of words, and how many rows are over each
  // verse.
  lyrics: number
  rowsOver: number[]
  // The line of the first name of a chord's notes, and the top of the
  // recorder fingerings.
  noteNames: number
  fingerings: number
}

// The staff line a row of a verse sits on, its first unless another is asked
// for.
export function lyricLine(rows: TextRows, verse: number, row = 0): number {
  const over = rows.rowsOver[verse - 1] ?? verse - 1
  return rows.lyrics + (over + row) * VERSE_STEP
}

// VexFlow draws a text note three lines above the line it is given.
const TEXT_LINE_OFFSET = 3

// A chord symbol, or one row of a verse's words, at an event.
export type EngravedText = {
  verse?: number
  voice: number
  event: number
  note: SpacedText
}

export type EngravedStaff = {
  noteVoices: Voice[]
  // The drawn note of each event of each voice of the measure. A measure
  // of nothing but rests is drawn as one centred rest and has none here.
  notes: StaveNote[][]
  // That one centred rest.
  measureRest: StaveNote | undefined
  tabVoices: Voice[]
  // The frets of each event of each voice, for those the tablature has.
  tabNotes: (TabNote | undefined)[][]
  textVoices: Voice[]
  // What follows the notes and takes no room of its own, as lines of words do.
  // A measure is no wider for these.
  roomlessVoices: Voice[]
  // The syllables drawn under each event of each voice.
  syllables: Syllable[][][]
  // The words and chord symbols of the measure, each with its event.
  texts: EngravedText[]
  // What keeps the room of the words at each event that has any.
  words: { voice: number; event: number; note: Note }[]
  under: UnderNote[]
  beams: Beam[]
  // The tremolos between two notes, drawn once their notes are.
  tremolos: AlternatingTremolo[]
  // The notes with a tremolo's strokes through their stems.
  struck: Struck[]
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

// A measure of nothing but rests in one voice and under one clef is drawn as
// one centred whole rest, whatever its time and the text over or under it.
function isMeasureRest(measure: StaffMeasure): boolean {
  const sounding = measure.voices.filter((voice) => voice.events.length > 0)
  const only = sounding[0]
  return (
    sounding.length === 1 &&
    only !== undefined &&
    // A clef that changes among the rests stands before one of them.
    measure.clefChanges === undefined &&
    only.events.every((event) => event.notes.length === 0)
  )
}

function tabNotes(
  measure: StaffMeasure,
  voice: number,
  neck: Neck,
): (TabNote | undefined)[] {
  const { events } = measure.voices[voice] ?? { events: [] }
  return events.map((event, index) => {
    const placed = neckPlaces(measure, { voice, event: index }, neck).flatMap(
      (position, place) => {
        const written = event.notes[place]
        return position && written ? [{ position, written }] : []
      },
    )
    const positions = placed.map(({ position, written }) => ({
      str: position.string,
      fret: written.inParentheses ? `(${position.fret})` : position.fret,
    }))
    if (positions.length === 0) return undefined
    const note = new TabNote({ ...struct(event), positions })
    const top = positions.at(-1)
    if (event.grace && top) {
      addGraceFrets(note, event.grace, top.str, neck)
    }
    addArpeggio(note, event)
    placed.forEach(({ written }, place) => {
      addShortSlides(note, written, place)
      addBend(note, written.bend, place)
    })
    return note
  })
}

function tabVoice(
  meta: MeasureMeta,
  { events }: ScoreVoice,
  runs: TupletRun[],
  frets: (TabNote | undefined)[],
): Voice {
  const notes = events.map(
    (event, index) => frets[index] ?? new GhostNote(struct(event)),
  )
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

// Adds the text over and under one voice: chord symbols, dynamics, and lyrics.
// Words at the notes have only their room here, and are drawn once the notes of
// their system have their places.
function addText(
  engraved: EngravedStaff,
  measure: StaffMeasure,
  voice: number,
  meta: MeasureMeta,
  rows: TextRows,
): void {
  const events = measure.voices[voice]?.events ?? []
  const chordSymbols = textVoice(meta, events, (event, index) => {
    if (!event.chordSymbol) return undefined
    const note = new SpacedText({
      ...struct(event),
      text: withAccidentalSigns(event.chordSymbol),
    })
      .setLine(rows.chordSymbols + TEXT_LINE_OFFSET)
      .setJustification(TextNote.Justification.LEFT)
    engraved.texts.push({ voice, event: index, note })
    return note
  })
  let haveWordsRoom = false
  const words = textVoice(meta, events, ({ words: text, ...event }, index) => {
    if (text === undefined) return undefined
    const room = roomOfWords(text, event.wordsBelow ? 'below' : 'above')
    if (room > 0) haveWordsRoom = true
    const note = new GhostNote(struct(event)).setWidth(room)
    engraved.words.push({ voice, event: index, note })
    return note
  })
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
  const lyrics = [...verses].flatMap((verse) => {
    const wrapped = events.map((event) => {
      const lyric = event.lyrics?.find((l) => l.verse === verse)
      return lyric && { lyric, texts: lyricRows(lyric.text) }
    })
    const rowCount = Math.max(...wrapped.map((one) => one?.texts.length ?? 0))
    // The first row of each event, while its last is yet to be made.
    const firsts = new Map<number, Syllable['first']>()
    return Array.from({ length: rowCount }, (_, row) =>
      textVoice(meta, events, (event, index) => {
        const { lyric, texts = [] } = wrapped[index] ?? {}
        const text = texts[row]
        if (!lyric || text === undefined) return undefined
        const line = lyricLine(rows, verse, row)
        const note = new SpacedText({ ...struct(event), text })
          .setLine(line + TEXT_LINE_OFFSET)
          .setJustification(TextNote.Justification.CENTER)
        engraved.texts.push({ verse, voice, event: index, note })
        const first = firsts.get(index) ?? { note, line }
        firsts.set(index, first)
        if (row === texts.length - 1) {
          engraved.syllables[voice]?.[index]?.push({
            note,
            first,
            verse,
            line,
            text: lyric.text,
            hyphenAfter: lyric.hyphenAfter === true,
          })
        }
        return note
      }),
    )
  })
  if (words) {
    const list = haveWordsRoom ? engraved.textVoices : engraved.roomlessVoices
    list.push(words)
  }
  for (const text of [chordSymbols, dynamics, ...lyrics]) {
    if (text) engraved.textVoices.push(text)
  }
}

export function engraveStaff(
  score: Score,
  slot: StaffSlot,
  index: number,
  rows: TextRows,
  hasOctaveMarks: boolean,
): EngravedStaff {
  // The notes are drawn where they are written, and a guitar's tablature
  // says where they sound.
  const sounding = staffMeasureAt(score, { ...slot, measure: index })
  const measure = measuresOf(score, slot)[index] ?? sounding
  const meta = measureMetaAt(score, index)
  const { capo = 0, instrument } = partOf(score, slot)
  const tuning = tabTuning(score, slot)
  const engraved: EngravedStaff = {
    noteVoices: [],
    notes: measure.voices.map(() => []),
    measureRest: undefined,
    tabVoices: [],
    tabNotes: measure.voices.map(() => []),
    textVoices: [],
    roomlessVoices: [],
    syllables: measure.voices.map(({ events }) => events.map(() => [])),
    texts: [],
    words: [],
    under: underNotes(score, slot, index),
    beams: [],
    tremolos: [],
    struck: [],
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
  const voices = voicesIn(measure)
  const accidentals = accidentalsOf(score, slot, index, meta.key)
  measure.voices.forEach((scoreVoice, voiceIndex) => {
    const { events } = scoreVoice
    if (events.length === 0) return
    const runs = tupletRuns(events)
    const clefs = clefsOfEvents(measure, scoreVoice)
    const pairs = tremoloEnds(events)
    const notes = events.map((event, e) => {
      const clef = clefs[e] ?? measure.clef
      const between =
        pairs[e] && events[pairs[e] === 'stop' ? e - 1 : e]?.tremoloToNext
      const note = staveNote(event, clef, voiceIndex, voices, between)
      addAccidentals(note, event, accidentals.notes[voiceIndex]?.[e] ?? [])
      if (event.grace) {
        const signs = accidentals.grace[voiceIndex]?.[e] ?? []
        const isLower = voices > 1 && voiceIndex > 0
        addGraceNotes(note, event.grace, clef, isLower, signs)
      }
      if (instrument === 'guitar') {
        addFrettingFingers(note, event, clef)
        const heads = headIndexes(event)
        event.notes.forEach((written, index) => {
          addShortSlides(note, written, heads[index] ?? 0)
          addBend(note, written.bend, heads[index] ?? 0)
        })
      }
      addParentheses(note, event)
      addArpeggio(note, event)
      if (event.tremolo) {
        const beams = BEAMS[event.duration.base]
        engraved.struck.push({ note, strokes: event.tremolo, beams })
      }
      return note
    })
    engraved.tremolos.push(...tremolosBetween(events, notes, voices > 1))
    const side = bracketSide(voiceIndex, voices)
    const own = tuplets(notes, runs, side)
    const beamed = beamRuns(scoreVoice, meta.time)
    engraved.tuplets.push(...own)
    engraved.beams.push(
      ...beamed.flatMap(({ from, to }) =>
        Beam.generateBeams(notes.slice(from, to), {
          groups: [ONE_BEAM],
          ...(voices > 1
            ? { stemDirection: voiceIndex === 0 ? Stem.UP : Stem.DOWN }
            : {}),
        }),
      ),
    )
    runs.forEach((run, index) => {
      if (!beamOver(beamed, run)) own[index]?.setBracket(side)
    })
    // A beam may have turned a stem, so these come after it.
    events.forEach((event, e) => {
      const note = notes[e]
      if (!note) return
      enlargeHeads(note, event)
      addArticulations(note, event)
    })
    engraved.noteVoices.push(softVoice(meta, notes))
    engraved.notes[voiceIndex] = notes
    if (tuning) {
      const heard = sounding.voices[voiceIndex] ?? scoreVoice
      const frets = tabNotes(sounding, voiceIndex, { tuning, capo })
      engraved.tabNotes[voiceIndex] = frets
      engraved.tabVoices.push(tabVoice(meta, heard, runs, frets))
    }
    const under = engraved.under.filter(({ voice }) => voice === voiceIndex)
    if (under.length > 0) {
      engraved.textVoices.push(roomVoice(meta, events, runs, under))
    }
    addText(engraved, measure, voiceIndex, meta, rows)
  })
  addClefChanges(measure, engraved.notes, hasOctaveMarks)
  return engraved
}
