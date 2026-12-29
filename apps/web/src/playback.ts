// Playing the open score.

import {
  clefsOfEvents,
  measureTicks,
  midiNumber,
  performScore,
  soundOf,
  ticksPlayed,
  timeOfEvent,
  type Clef,
  type Cursor,
  type Instrument,
  type Note,
  type Performance,
  type PerformedNote,
  type Pitch,
  type Sound,
} from '@gakufu/core'
import {
  areFetched,
  expectSound,
  fetchSounds,
  noteSound,
  Player,
  SoundOff,
} from '@gakufu/playback'
import { useSyncExternalStore } from 'react'
import { refuse, selected, type Editor } from './editor.ts'
import {
  NOT_STARTED,
  NOT_TOUCHED,
  SLOW,
  STOPPED,
  TAKEN,
} from './soundNotices.ts'
import { instrumentOf, notLoadedNotice } from './sounds.ts'
import { getEditor, isHeld, update } from './store.ts'
import type { Told } from './pointer.ts'

const player = new Player(() => {
  paused = whereItIs()
  update((editor) => refuse(editor, STOPPED))
})
// Chords heard from the panel, which don't stop the score.
const auditions = new Player()
// The piano's keys, each with a player of its own, so that keys pressed
// together sound together and one struck again starts anew.
const keyPlayers = new Map<number, Player>()
let performance: Performance | undefined
// What was playing when it was paused, so the same key carries on from
// there; anything else starts again from the selected note.
type Place = Pick<Editor, 'score' | 'selection'>
let paused: Place | undefined

function whereItIs(): Place {
  const { score, selection } = getEditor()
  return { score, selection }
}

// Why the sound did not come. An error that is not the browser's refusal is
// a fault of ours, and is thrown on.
function whyNoSound(error: unknown): Told | string {
  if (error instanceof SoundOff && error.isInterrupted) return TAKEN
  const isSilence = error instanceof SoundOff || error instanceof DOMException
  if (!isSilence) throw error
  const isForbidden =
    !navigator.userActivation.hasBeenActive || error.name === 'NotAllowedError'
  return isForbidden ? NOT_TOUCHED : NOT_STARTED
}

// By now a sound has started, or it is said that it is waited for.
const SLOW_MILLISECONDS = 1000

// Plays with a player, and says on the status line why when no sound comes,
// or that one is slow to.
async function playOn(on: Player, from?: number): Promise<void> {
  const slow = setTimeout(() => {
    if (on.isPlaying) update((editor) => refuse(editor, SLOW))
  }, SLOW_MILLISECONDS)
  try {
    await on.play(from)
    if (on.isPlaying && getEditor().notice === SLOW) update((editor) => editor)
  } catch (error) {
    const why = whyNoSound(error)
    update((editor) => refuse(editor, why))
  } finally {
    clearTimeout(slow)
  }
}

// The playing of the score that is waiting for its sounds' recordings.
// Pressing Play again before they have come calls it off.
let waiting: object | undefined

// Plays the score once the recordings of its sounds are here. Where some
// couldn't be fetched, it plays in the app's own sounds and the status
// line says so.
async function playScore(sounds: Sound[], from?: number): Promise<void> {
  const mine = {}
  waiting = mine
  expectSound()
  // With nothing to fetch the score is playing before this returns, as
  // whoever pressed Play is shown at once.
  const unfetched = areFetched(sounds) ? [] : await fetchSounds(sounds)
  if (waiting !== mine) return
  waiting = undefined
  await playOn(player, from)
  if (unfetched.length === 0) return
  update((editor) => refuse(editor, notLoadedNotice(unfetched)))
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
    noteSound('Pause pressed')
    player.pause()
    paused = { score, selection }
    return
  }
  noteSound('Play pressed')
  const sounds = score.parts.map(soundOf)
  const hasMore = performance && player.position < performance.length
  if (paused?.score === score && paused.selection === selection && hasMore) {
    void playScore(sounds)
    return
  }
  paused = undefined
  performance = performScore(score)
  player.load(performance)
  const [first] = selected(editor)
  const from = first && timeOfEvent(score, performance, first)
  void playScore(sounds, from ?? 0)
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

// The notes of one event, with the part and the measure it is in and the
// clef of its staff there.
export type NoteGroup = {
  part: number
  clef: Clef
  measure: number
  notes: Note[]
}

// The notes sounding now while the score plays, as the score writes
// them, each event's notes together.
export function soundingEvents(): NoteGroup[] | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const { score } = getEditor()
  const events = new Map<string, NoteGroup>()
  for (const note of performance.notes) {
    if (note.start > position || position >= note.start + note.length) continue
    const { part, staff, measure, voice, event } = note.source
    const staffMeasure = score.parts[part]?.staves[staff]?.measures[measure]
    if (!staffMeasure) continue
    const inVoice = staffMeasure.voices[voice]
    const written = inVoice?.events[event]?.notes ?? []
    const key = `${part}:${staff}:${measure}:${voice}:${event}`
    const clefs = inVoice ? clefsOfEvents(staffMeasure, inVoice) : []
    const entry = events.get(key) ?? {
      part,
      clef: clefs[event] ?? staffMeasure.clef,
      measure,
      notes: [],
    }
    entry.notes.push(...written.filter((n) => midiNumber(n) === note.midi))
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
  await playOn(alone, 0)
}

const AUDITION_SECONDS = 1.5

// Plays a few notes together once. The recordings of a sampled sound are not
// fetched for it: until they are here for another reason, the notes are in the
// app's own sound.
function playOnce(alone: Player, notes: Pitch[], sound: Sound): void {
  void playAlone(
    alone,
    notes.map((note) => ({
      start: 0,
      length: AUDITION_SECONDS,
      midi: midiNumber(note),
      instrument: instrumentOf(sound),
      sound,
    })),
  )
}

// Plays a chord from the chord panel in the sound of its part, in place of
// the one before.
export function audition(notes: Pitch[], sound: Sound): void {
  playOnce(auditions, notes, sound)
}

// Plays a key of the piano keyboard, over the others that still sound.
export function soundKey(note: Pitch, sound: Sound): void {
  const midi = midiNumber(note)
  const key = keyPlayers.get(midi) ?? new Player()
  keyPlayers.set(midi, key)
  playOnce(key, [note], sound)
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

// Fetches the recordings of a sound, when it is played from recordings, and
// says whether they are here and still wanted. Where they can't be fetched,
// the notice says so.
async function broughtFor(sound: Sound, notice: string): Promise<boolean> {
  const mine = {}
  asked = mine
  const unfetched = await fetchSounds([sound])
  if (asked !== mine) return false
  if (unfetched.length === 0) return true
  update((editor) => refuse(editor, notice))
  return false
}

// Fetches what the sound that was just chosen for a part is played from.
export async function fetchSound(sound: Sound): Promise<void> {
  await broughtFor(sound, notLoadedNotice([sound]))
}

// Plays a short phrase in a sound, to hear it before it is chosen, once its
// recordings are here.
export async function hearSound(sound: Sound): Promise<void> {
  // Why it was not heard the last time may no longer be so.
  update((editor) => editor)
  expectSound()
  if (!(await broughtFor(sound, notLoadedNotice([sound])))) return
  const instrument = instrumentOf(sound)
  const phrase = PHRASES[instrument]
  await playAlone(
    auditions,
    phrase.map((note) => ({ ...note, instrument, sound })),
  )
}
