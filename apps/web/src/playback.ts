// Playing the open score.

import {
  clefsOfEvents,
  measureTicks,
  soundedNotes,
  midiNumber,
  performScore,
  ticksPlayed,
  timeOfEvent,
  type Clef,
  type Cursor,
  type EventRef,
  type ImportedSound,
  type Instrument,
  type Note,
  type Performance,
  type PerformedNote,
  type Pitch,
  type Score,
  type Sound,
  type StaffTime,
} from '@gakufu/core'
import {
  areReady,
  expectSound,
  fetchSounds,
  isImported,
  Player,
  SoundOff,
  type Sounded,
} from '@gakufu/playback'
import { SoundfontError } from '@gakufu/soundfont/error'
import { useSyncExternalStore } from 'react'
import { refuse, selected, type Selection } from './editor.ts'
import { timeOf } from './hands.ts'
import { loadSoundfonts, NotFetched } from './lazy.ts'
import { instrumentOf, notLoadedNotice } from './sounds.ts'
import { getEditor, isHeld, update } from './store.ts'
import type { Told } from './pointer.ts'

const player = new Player()
// Chords heard from the panel, which don't stop the score.
const auditions = new Player()
// The piano's keys, each with a player of its own, so that keys pressed
// together sound together and one struck again starts anew.
const keyPlayers = new Map<number, Player>()
let performance: Performance | undefined
// What was playing when it was paused, so the same key carries on from
// there; anything else starts again from the selected note.
let paused: { score: Score; selection: Selection | undefined } | undefined

const NOT_TOUCHED: Told = {
  keys: 'No sound yet. Click the page, then Play.',
  touch: 'No sound yet. Tap the page, then Play.',
}
// Said of a take's click too, which is the same sound.
export const NOT_STARTED = 'No sound: the browser couldn’t start it. Reload.'

// Does what makes a sound, and says on the status line why when there is
// none.
async function sounding(make: () => Promise<void>): Promise<void> {
  try {
    await make()
  } catch (error) {
    // Anything else is a fault of ours.
    const isSilence = error instanceof SoundOff || error instanceof DOMException
    if (!isSilence) throw error
    const isForbidden =
      !navigator.userActivation.hasBeenActive ||
      error.name === 'NotAllowedError'
    update((editor) => refuse(editor, isForbidden ? NOT_TOUCHED : NOT_STARTED))
  }
}

// Reads what notes in imported sounds are played from, and says why where some
// can't be.
async function bringImported(notes: Sounded[]): Promise<string | undefined> {
  try {
    const { bring } = await loadSoundfonts()
    return await bring(notes)
  } catch (error) {
    if (error instanceof SoundfontError || error instanceof NotFetched) {
      return error.message
    }
    throw error
  }
}

// Brings what these notes are played from, and says why where some can't be:
// those then play in the app's own sound.
async function bringSounds(notes: Sounded[]): Promise<string | undefined> {
  const sounds = notes.map(({ instrument, sound = instrument }) => sound)
  const unfetched = await fetchSounds(
    sounds.filter((sound): sound is Sound => !isImported(sound)),
  )
  const refusal = sounds.some(isImported)
    ? await bringImported(notes)
    : undefined
  return unfetched.length > 0 ? notLoadedNotice(unfetched) : refusal
}

// The playing of the score that is waiting for its sounds' recordings.
// Pressing Play again before they have come calls it off.
let waiting: object | undefined

// Plays the score once the recordings of its sounds are here. Where some
// couldn't be fetched, it plays in the app's own sounds and the status
// line says so.
function playScore(notes: Sounded[], from?: number): Promise<void> {
  const mine = {}
  waiting = mine
  return sounding(async () => {
    expectSound()
    // With nothing to fetch the score is playing before this returns, as
    // whoever pressed Play is shown at once.
    const refusal = areReady(notes) ? undefined : await bringSounds(notes)
    if (waiting !== mine) return
    waiting = undefined
    await player.play(from)
    if (refusal) update((editor) => refuse(editor, refusal))
  }).finally(() => {
    if (waiting === mine) waiting = undefined
  })
}

export function isPlaying(): boolean {
  return player.isPlaying
}

// Whether the score is playing, for whatever shows that. It also changes
// by itself, when the score reaches its end.
export function usePlaying(): boolean {
  return useSyncExternalStore(
    (listener) => player.onPlayingChange(listener),
    () => player.isPlaying,
  )
}

// Plays from the first selected note, or pauses. After a pause with nothing
// changed, it carries on from where it stopped.
export function togglePlayback(): void {
  // Why there was no sound the last time is no longer so.
  update((editor) => editor)
  const editor = getEditor()
  const { score, selection } = editor
  if (waiting) {
    waiting = undefined
    return
  }
  if (player.isPlaying) {
    player.pause()
    paused = { score, selection }
    return
  }
  const isWhereItWas = paused?.score === score && paused.selection === selection
  if (performance && isWhereItWas && player.position < performance.length) {
    void playScore(performance.notes)
    return
  }
  paused = undefined
  performance = performScore(score)
  player.load(performance)
  const [first] = selected(editor)
  const from = first && timeOfEvent(score, performance, first)
  void playScore(performance.notes, from ?? 0)
}

// Stops, and keeps the speed chosen for the score.
export function stopPlayback(): void {
  waiting = undefined
  player.stop()
  paused = undefined
}

// Stops for good, as its score is closed. The next one starts at its own
// speed.
export function closePlayback(): void {
  stopPlayback()
  asked = undefined
  auditions.stop()
  for (const key of keyPlayers.values()) key.stop()
  player.setTempoScale(1)
}

export function setSpeed(scale: number): void {
  player.setTempoScale(scale)
}

// Where the sound is now, as a place in the score's top staff.
export function playhead(): Cursor | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const measure = performance.measures.findLast((m) => m.start <= position)
  const meta = measure && getEditor().score.measures[measure.measure]
  if (!measure || !meta) return undefined
  // A fermata holds the playhead where the sound is held.
  const end = measure.start + measure.length
  const through = Math.min(
    1,
    ticksPlayed(measure, position) / ticksPlayed(measure, end),
  )
  return {
    part: 0,
    staff: 0,
    measure: measure.measure,
    voice: 0,
    tick: through * measureTicks(meta.time),
  }
}

// The notes of one event, with where it is, when it starts, and the clef of
// its staff there.
export type NoteGroup = {
  at: EventRef
  time: StaffTime
  clef: Clef
  notes: Note[]
  // Every note of the event, which a guitar's are placed with.
  among: Note[]
}

// The notes sounding now while the score plays, as the score writes
// them, each event's notes together.
export function soundingEvents(): NoteGroup[] | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const { score } = getEditor()
  const events = new Map<string, NoteGroup>()
  const heard = performance.notes
    .filter(
      ({ start, length }) => start <= position && position < start + length,
    )
    .flatMap(soundedNotes)
    .filter(({ start, end }) => start <= position && position < end)
  for (const note of heard) {
    const { part, staff, measure, voice, event } = note.source
    const staffMeasure = score.parts[part]?.staves[staff]?.measures[measure]
    const inVoice = staffMeasure?.voices[voice]
    const written = inVoice?.events[event]?.notes
    if (!staffMeasure || !inVoice || !written) continue
    const key = `${part}:${staff}:${measure}:${voice}:${event}`
    const clefs = clefsOfEvents(staffMeasure, inVoice)
    const entry = events.get(key) ?? {
      at: note.source,
      time: timeOf(score, note.source),
      clef: clefs[event] ?? staffMeasure.clef,
      notes: [],
      among: written,
    }
    // The upper note of a trill, and what a glissando goes through, are the
    // top note's, and are written nowhere.
    const top = written.slice(-1)
    const own = written.filter((n) => midiNumber(n) === note.midi)
    entry.notes.push(...(own.length > 0 ? own : top))
    events.set(key, entry)
  }
  return [...events.values()]
}

// Plays notes by themselves, without stopping the score. A take would hear
// them and write them as played, so while one is on they are refused, which
// `update` says.
async function playAlone(
  alone: Player,
  notes: Omit<PerformedNote, 'source'>[],
): Promise<void> {
  if (isHeld()) {
    update((editor) => editor)
    return
  }
  alone.load({
    notes: notes.map((note) => ({
      ...note,
      source: { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
    })),
    measures: [],
    pedals: [],
    length: Math.max(...notes.map((note) => note.start + note.length)),
  })
  await alone.play(0)
}

const AUDITION_SECONDS = 1.5

// Plays a few notes together once. The recordings of a sampled sound are not
// fetched for it: until they are here for another reason, the notes are in the
// app's own sound. What an imported one needs is in the browser, and is read.
function playOnce(alone: Player, pitches: Pitch[], timbre: Timbre): void {
  const notes = pitches.map((pitch) => ({
    start: 0,
    length: AUDITION_SECONDS,
    midi: midiNumber(pitch),
    ...timbre,
  }))
  void sounding(async () => {
    if (isImported(timbre.sound) && !areReady(notes)) {
      expectSound()
      await bringImported(notes)
    }
    await playAlone(alone, notes)
  })
}

// What notes that are no score's are played in.
export type Timbre = {
  sound: Sound | ImportedSound
  // The one its part is for, whose own sound stands in for one that is not
  // here.
  instrument: Instrument
}

// Plays a chord from the chord panel in the sound of its part, in place of
// the one before.
export function audition(notes: Pitch[], timbre: Timbre): void {
  playOnce(auditions, notes, timbre)
}

// Plays a key of the piano keyboard, over the others that still sound.
export function soundKey(note: Pitch, timbre: Timbre): void {
  const midi = midiNumber(note)
  const key = keyPlayers.get(midi) ?? new Player()
  keyPlayers.set(midi, key)
  playOnce(key, [note], timbre)
}

type PhraseNote = Pick<PerformedNote, 'start' | 'length' | 'midi' | 'slur'>

// A few notes that show each instrument's sounds off: for a piano a broken
// chord and then the chord, for a guitar its open strings one after
// another and left to ring, and for a recorder a run of notes, two of
// them slurred, and one held.
const PHRASES: Record<Instrument, PhraseNote[]> = {
  piano: [
    { start: 0, length: 0.25, midi: 60 },
    { start: 0.25, length: 0.25, midi: 64 },
    { start: 0.5, length: 0.25, midi: 67 },
    { start: 0.75, length: 0.25, midi: 72 },
    ...[48, 60, 64, 67].map((midi) => ({ start: 1, length: 1.5, midi })),
  ],
  guitar: [40, 45, 50, 55, 59, 64].map((midi, string) => ({
    start: string * 0.2,
    length: 2.6 - string * 0.2,
    midi,
  })),
  recorder: [
    { start: 0, length: 0.25, midi: 72 },
    { start: 0.25, length: 0.25, midi: 74 },
    {
      start: 0.5,
      length: 0.25,
      midi: 76,
      slur: { fromBefore: false, toNext: true },
    },
    {
      start: 0.75,
      length: 0.25,
      midi: 77,
      slur: { fromBefore: true, toNext: false },
    },
    { start: 1, length: 1.5, midi: 79 },
  ],
}

// The last choosing or hearing of a sound in the open score. What came of
// one before it is no longer of interest once its recordings come or fail.
let asked: object | undefined

// Brings what notes are played from, and says whether it is here and still
// wanted. Where it can't be brought, the status line says why.
async function broughtFor(notes: Sounded[]): Promise<boolean> {
  const mine = {}
  asked = mine
  const refusal = await bringSounds(notes)
  if (asked !== mine) return false
  if (refusal) update((editor) => refuse(editor, refusal))
  return !refusal
}

// The phrase that shows a sound off: that of the instrument its recordings
// are of, or for an imported one, which can be of anything, of its part's.
function phraseIn({ sound, instrument }: Timbre) {
  const own = isImported(sound) ? instrument : instrumentOf(sound)
  return PHRASES[own].map((note) => ({ ...note, instrument: own, sound }))
}

// Fetches what the sound that was just chosen for a part is played from.
export function fetchSound(sound: Sound): Promise<void> {
  return sounding(async () => {
    await broughtFor(phraseIn({ sound, instrument: instrumentOf(sound) }))
  })
}

// Plays a short phrase in a sound, to hear it before it is chosen, once its
// recordings are here.
export function hearSound(timbre: Timbre): Promise<void> {
  // Why it was not heard the last time may no longer be so.
  update((editor) => editor)
  return sounding(async () => {
    expectSound()
    const phrase = phraseIn(timbre)
    if (await broughtFor(phrase)) await playAlone(auditions, phrase)
  })
}
