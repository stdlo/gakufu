// Playing the open score.

import {
  beatsBefore,
  clefsOfEvents,
  measureTicks,
  midiNumber,
  performPassage,
  performScore,
  soundOf,
  ticksPlayed,
  timeOfEvent,
  type ClickBeat,
  type Clef,
  type Cursor,
  type Instrument,
  type Note,
  type Passage,
  type PerformedNote,
  type Pitch,
  type Score,
  type Sound,
} from '@gakufu/core'
import {
  areFetched,
  expectSound,
  fetchSounds,
  keepSamples,
  noteSound,
  Player,
  SoundOff,
} from '@gakufu/playback'
import { useSyncExternalStore } from 'react'
import { refuse, selected, type Editor } from './editor.ts'
import { endRepeating, startRepeating } from './passage.ts'
import {
  NOT_STARTED,
  NOT_TOUCHED,
  SLOW,
  STOPPED,
  TAKEN,
} from './soundNotices.ts'
import { instrumentOf, loadingNotice, notLoadedNotice } from './sounds.ts'
import { getEditor, isHeld, onChange, update } from './store.ts'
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
// The sounds of the parts as they were when what plays was made.
let performed: Sound[] = []
// The passage that repeats, and the score, as the next round has them.
let repeated: { score: Score; passage: Passage } | undefined
// Whether a measure is counted in before a passage, which is chosen for the
// open score as its speed is.
let countsIn = false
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
async function playOn(
  on: Player,
  from?: number,
  countIn?: ClickBeat[],
): Promise<void> {
  const slow = setTimeout(() => {
    if (on.isPlaying) update((editor) => refuse(editor, SLOW))
  }, SLOW_MILLISECONDS)
  try {
    await on.play(from, countIn)
    if (on.isPlaying && getEditor().notice === SLOW) update((editor) => editor)
  } catch (error) {
    const why = whyNoSound(error)
    update((editor) => refuse(editor, why))
  } finally {
    clearTimeout(slow)
  }
}

// The last bringing of recordings for the open score. What came of one
// before it is no longer of interest once they come or fail.
let asked: object | undefined

// Fetches the recordings of those of these sounds that are played from
// recordings, and says whether they are here and still wanted. Where some
// can't be fetched, a notice says so. The recordings of sounds that are
// neither these, nor a part's, nor playing now are let go of.
async function bring(sounds: Sound[]): Promise<boolean> {
  const mine = {}
  asked = mine
  const parts = getEditor().score.parts.map(soundOf)
  const heard = player.isPlaying ? performed : []
  keepSamples(new Set([...sounds, ...parts, ...heard]))
  const unfetched = await fetchSounds(sounds)
  if (asked !== mine) return false
  if (unfetched.length === 0) return true
  update((editor) => refuse(editor, notLoadedNotice(unfetched)))
  return false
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
// changed, it carries on from where it stopped. A passage that repeats is
// ended by the same press, and goes on only where the sound was taken from
// it. A part whose sound's recordings are not here yet is heard in the app's
// own sound until they are.
export function togglePlayback(): void {
  // Why there was no sound the last time is no longer so.
  update((editor) => editor)
  const { score, selection } = getEditor()
  if (player.isPlaying) {
    noteSound('Pause pressed')
    if (repeated) {
      stopPlayback()
      return
    }
    player.pause()
    paused = { score, selection }
    return
  }
  noteSound('Play pressed')
  const { performance, position } = player.heard
  const hasMore = position < performance.length
  if (paused?.score === score && paused.selection === selection && hasMore) {
    void playOn(player)
  } else {
    stopPlayback()
    const whole = performScore(score)
    performed = score.parts.map(soundOf)
    player.load(whole)
    const [first] = selected(getEditor())
    const from = first && timeOfEvent(score, whole, first)
    void playOn(player, from ?? 0)
  }
  void bring(performed)
}

// Plays the selected notes or measures round and round, or with one note
// selected its measure, until it is pressed again or playing is ended in any
// other way.
export function toggleRepeating(): void {
  if (repeated && player.isPlaying) {
    noteSound('Repeat pressed again')
    stopPlayback()
    return
  }
  noteSound('Repeat pressed')
  stopPlayback()
  update(startRepeating)
  const { score, passage } = getEditor()
  // Nothing is changed while a take is played in, which `update` says.
  if (!passage) return
  repeated = { score, passage }
  // Where no sound comes, Play tries the passage again.
  paused = whereItIs()
  performed = score.parts.map(soundOf)
  player.loadPassage(performPassage(score, passage))
  void playOn(player, 0, countsIn ? beatsBefore(score, passage) : [])
  void bring(performed)
}

// What is changed in the passage that repeats, or where its ends are, is
// heard from its next round.
onChange(() => {
  if (!repeated) return
  const { score, passage } = getEditor()
  if (!passage) return
  if (score === repeated.score && passage === repeated.passage) return
  repeated = { score, passage }
  player.changePassage(performPassage(score, passage))
})

// Stops, and keeps the speed chosen for the score.
export function stopPlayback(): void {
  player.stop()
  paused = undefined
  if (!repeated) return
  repeated = undefined
  update(endRepeating)
}

// Stops for good, as its score is closed. The next one starts at its own
// speed.
export function closePlayback(): void {
  stopPlayback()
  asked = undefined
  auditions.stop()
  for (const key of keyPlayers.values()) key.stop()
  player.setTempoScale(1)
  countsIn = false
  keepSamples(new Set())
}

export function setSpeed(scale: number): void {
  player.setTempoScale(scale)
}

export function setCountIn(isOn: boolean): void {
  countsIn = isOn
}

// Where the sound is now, as a place in the score's top staff.
export function playhead(): Cursor | undefined {
  if (!player.isPlaying) return undefined
  const { performance, position } = player.heard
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
  if (!player.isPlaying) return undefined
  const { performance, position } = player.heard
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

// Fetches what the sound that was just chosen for a part is played from.
export async function fetchSound(sound: Sound): Promise<void> {
  await bring([sound])
}

// Plays a short phrase in a sound, to hear it before it is chosen, once its
// recordings are here.
export async function hearSound(sound: Sound): Promise<void> {
  // Why it was not heard the last time may no longer be so.
  update((editor) => editor)
  expectSound()
  const loading = loadingNotice(sound)
  if (!areFetched([sound])) update((editor) => refuse(editor, loading))
  if (!(await bring([sound]))) return
  if (getEditor().notice === loading) update((editor) => editor)
  const instrument = instrumentOf(sound)
  const phrase = PHRASES[instrument]
  await playAlone(
    auditions,
    phrase.map((note) => ({ ...note, instrument, sound })),
  )
}
