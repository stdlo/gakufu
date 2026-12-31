// The fields the model has. A file can hold others: a later Gakufu may have
// written them, or anyone. They are taken out as it is opened, so the score
// opens and nothing goes along that was not checked. A field whose loss would
// change the music comes with a new `SCHEMA_VERSION`, which an older Gakufu
// refuses in words.

import type {
  Beam,
  Bend,
  ClefChange,
  Duration,
  Event,
  GraceNotes,
  ImportedSound,
  Ornament,
  KeySignature,
  Lyric,
  MeasureMeta,
  Note,
  OctaveLine,
  Part,
  Pitch,
  Score,
  Staff,
  StaffMeasure,
  StaffTime,
  TimeSignature,
  Tuplet,
  Voice,
} from './model.ts'
import {
  EVENT_MARKS,
  NOTE_MARKS,
  type EventMarkField,
  type NoteMarkField,
} from './markTable.ts'

// Every field of a type, each of which has to be named.
type Fields<T> = Record<keyof Required<T>, true>

const SCORE: Fields<Score> = {
  id: true,
  schemaVersion: true,
  title: true,
  composer: true,
  textAbove: true,
  textBelow: true,
  lines: true,
  parts: true,
  measures: true,
}
const MEASURE_META: Fields<MeasureMeta> = {
  time: true,
  key: true,
  tempo: true,
  tempoBeat: true,
  pickup: true,
  repeatStart: true,
  repeatEnd: true,
  ending: true,
  tempoWords: true,
  rehearsal: true,
  segno: true,
  coda: true,
  toCoda: true,
  fine: true,
  jump: true,
  starts: true,
  recognized: true,
  compared: true,
}
const TIME: Fields<TimeSignature> = { beats: true, beatType: true }
const KEY: Fields<KeySignature> = { fifths: true, mode: true }
const PART: Fields<Part> = {
  instrument: true,
  staves: true,
  hand: true,
  tuning: true,
  capo: true,
  recorder: true,
  sound: true,
  importedSound: true,
  showTab: true,
  showFingerings: true,
  showNoteNames: true,
}
const RECORDER: Fields<NonNullable<Part['recorder']>> = {
  size: true,
  system: true,
}
const IMPORTED_SOUND: Fields<ImportedSound> = {
  font: true,
  fontName: true,
  bank: true,
  program: true,
  name: true,
}
const STAFF: Fields<Staff> = { measures: true, octaveLines: true }
const OCTAVE_LINE: Fields<OctaveLine> = { kind: true, from: true, to: true }
const STAFF_TIME: Fields<StaffTime> = { measure: true, tick: true }
const STAFF_MEASURE: Fields<StaffMeasure> = {
  clef: true,
  clefChanges: true,
  voices: true,
  unsureOf: true,
  unsureFrom: true,
  passed: true,
}
const CLEF_CHANGE: Fields<ClefChange> = { at: true, clef: true }
const VOICE: Fields<Voice> = { events: true, beams: true }
const BEAM: Fields<Beam> = { from: true, to: true }
// What an event and a note have besides their marks, which the table of
// marks names.
const EVENT: Fields<Omit<Event, EventMarkField>> = {
  duration: true,
  notes: true,
  hidden: true,
}
const DURATION: Fields<Duration> = { base: true, dots: true, tuplet: true }
const TUPLET: Fields<Tuplet> = { actual: true, normal: true }
const LYRIC: Fields<Lyric> = {
  verse: true,
  text: true,
  hyphenAfter: true,
  heldOver: true,
}
const PITCH: Fields<Pitch> = { step: true, alter: true, octave: true }
const NOTE: Fields<Omit<Note, NoteMarkField>> = PITCH
const GRACE: Fields<GraceNotes> = {
  pitches: true,
  slashed: true,
  slurred: true,
}
const BEND: Fields<Bend> = { by: true, before: true, released: true }
const ORNAMENT: Fields<Ornament> = { kind: true, alter: true, line: true }

function dropOthers(value: object, ...known: object[]): void {
  for (const name of Object.keys(value)) {
    if (!known.some((fields) => Object.hasOwn(fields, name))) {
      Reflect.deleteProperty(value, name)
    }
  }
}
function dropFromDuration(duration: Duration): void {
  dropOthers(duration, DURATION)
  if (duration.tuplet) dropOthers(duration.tuplet, TUPLET)
}

function dropFromEvent(event: Event): void {
  dropOthers(event, EVENT, EVENT_MARKS)
  dropFromDuration(event.duration)
  for (const note of event.notes) {
    dropOthers(note, NOTE, NOTE_MARKS)
    if (note.bend) dropOthers(note.bend, BEND)
  }
  for (const lyric of event.lyrics ?? []) dropOthers(lyric, LYRIC)
  if (event.grace) {
    dropOthers(event.grace, GRACE)
    for (const pitch of event.grace.pitches) dropOthers(pitch, PITCH)
  }
  if (event.ornament) dropOthers(event.ornament, ORNAMENT)
}

// Takes every field that the model does not have out of a score that was just
// read, and is nobody else's yet.
export function dropUnknownFields(score: Score): void {
  dropOthers(score, SCORE)
  for (const meta of score.measures) {
    dropOthers(meta, MEASURE_META)
    dropOthers(meta.time, TIME)
    dropOthers(meta.key, KEY)
    if (meta.tempoBeat) dropFromDuration(meta.tempoBeat)
  }
  for (const part of score.parts) {
    dropOthers(part, PART)
    if (part.recorder) dropOthers(part.recorder, RECORDER)
    if (part.importedSound) dropOthers(part.importedSound, IMPORTED_SOUND)
    for (const staff of part.staves) {
      dropOthers(staff, STAFF)
      for (const line of staff.octaveLines ?? []) {
        dropOthers(line, OCTAVE_LINE)
        dropOthers(line.from, STAFF_TIME)
        dropOthers(line.to, STAFF_TIME)
      }
      for (const measure of staff.measures) {
        dropOthers(measure, STAFF_MEASURE)
        for (const change of measure.clefChanges ?? []) {
          dropOthers(change, CLEF_CHANGE)
        }
        for (const voice of measure.voices) {
          dropOthers(voice, VOICE)
          for (const beam of voice.beams ?? []) dropOthers(beam, BEAM)
          voice.events.forEach(dropFromEvent)
        }
      }
    }
  }
}
