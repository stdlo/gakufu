// Playing the open score.

import {
  beatsBefore,
  clefsOfEvents,
  measureTicks,
  soundedNotes,
  midiNumber,
  performPassage,
  performScore,
  struckWith,
  soundOf,
  ticksPlayed,
  timeOfEvent,
  type ClickBeat,
  type Clef,
  type Cursor,
  type EventRef,
  type ImportedSound,
  type Instrument,
  type Note,
  type Passage,
  type PerformedNote,
  type Pitch,
  type Score,
  type Sound,
  type StaffTime,
} from '@gakufu/core'
import {
  areFetched,
  areReady,
  expectSound,
  fetchSounds,
  isImported,
  keepLayers,
  keepSamples,
  noteSound,
  Player,
  SoundOff,
  type Sounded,
} from '@gakufu/playback'
import type { Range } from '@gakufu/soundfont'
import { withSlashChords } from '@gakufu/theory'
import { SoundfontError } from '@gakufu/soundfont/error'
import { useSyncExternalStore } from 'react'
import { refuse, selected, type Editor } from './editor.ts'
import { timeOf } from './hands.ts'
import { loadSoundfonts, NotFetched } from './lazy.ts'
import { endRepeating, startRepeating } from './passage.ts'
import { phraseOf } from './phrases.ts'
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
import type { Refusal } from './soundfonts.ts'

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
let performed: (Sound | ImportedSound)[] = []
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

// Why a soundfont can't be read. Any other error is a fault of ours.
function refusalOf(error: unknown): Refusal {
  if (error instanceof SoundfontError || error instanceof NotFetched) {
    return { why: error.message }
  }
  throw error
}

// The sounds whose recordings are kept in memory. Those of any other are let
// go of.
let kept: (Sound | ImportedSound)[] = []

function theAppsOwn(sounds: (Sound | ImportedSound)[]): Sound[] {
  return sounds.filter((sound): sound is Sound => !isImported(sound))
}

function keepOnly(sounds: (Sound | ImportedSound)[]): void {
  kept = sounds
  keepSamples(new Set(theAppsOwn(kept)))
  keepLayers(kept.filter(isImported))
}

// Reads what notes in imported sounds are played from, and says why where some
// can't be.
async function bringImported(
  notes: Sounded[] | Promise<Sounded[]>,
): Promise<Refusal | undefined> {
  try {
    const { bring: read } = await loadSoundfonts()
    const refusal = await read(await notes)
    // A sound that nothing wants any more may have been read meanwhile.
    keepOnly(kept)
    return refusal
  } catch (error) {
    return refusalOf(error)
  }
}

// The last bringing of recordings for the open score. What came of one
// before it is no longer of interest once they come or fail.
let asked: object | undefined

// Brings the recordings of these sounds, of an imported one those that the
// notes need, and says whether the notes can be heard and are still wanted.
// Where some recordings can't be brought, a notice says why; the app's own
// sound stands in for a soundfont that is not here. The recordings of sounds
// that are neither these, nor a part's, nor playing now are let go of.
async function bring(
  sounds: (Sound | ImportedSound)[],
  notes: Sounded[] | Promise<Sounded[]>,
): Promise<boolean> {
  const mine = {}
  asked = mine
  const parts = getEditor().score.parts.map(soundOf)
  const heard = player.isPlaying ? performed : []
  keepOnly([...sounds, ...parts, ...heard])
  const [unfetched, refusal] = await Promise.all([
    fetchSounds(theAppsOwn(sounds)),
    sounds.some(isImported) ? bringImported(notes) : undefined,
  ])
  if (asked !== mine) return false
  if (unfetched.length > 0) {
    update((editor) => refuse(editor, notLoadedNotice(unfetched)))
    return false
  }
  if (refusal) update((editor) => refuse(editor, refusal.why))
  return !refusal || refusal.isMissing === true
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
    const whole = performScore(withSlashChords(score))
    performed = score.parts.map(soundOf)
    player.load(whole)
    const [first] = selected(getEditor())
    const from = first && timeOfEvent(score, whole, first)
    void playOn(player, from ?? 0)
  }
  void bring(performed, player.heard.performance.notes)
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
  const round = performPassage(withSlashChords(score), passage)
  player.loadPassage(round)
  void playOn(player, 0, countsIn ? beatsBefore(score, passage) : [])
  void bring(performed, round.notes)
}

// Reads what an edit has made a passage need of the imported sounds. Play has
// said already where one is not here.
async function bringForRound(notes: PerformedNote[]): Promise<void> {
  const imported = notes.filter(({ sound }) => sound && isImported(sound))
  if (areReady(imported)) return
  kept = [...kept, ...getEditor().score.parts.map(soundOf)]
  const refusal = await bringImported(imported)
  if (!refusal || refusal.isMissing) return
  update((editor) => refuse(editor, refusal.why))
}

// What is changed in the passage that repeats, or where its ends are, is
// heard from its next round.
onChange(() => {
  if (!repeated) return
  const { score, passage } = getEditor()
  if (!passage) return
  if (score === repeated.score && passage === repeated.passage) return
  repeated = { score, passage }
  const round = performPassage(withSlashChords(score), passage)
  player.changePassage(round)
  void bringForRound(round.notes)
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
  setSpeed(1)
  countsIn = false
  keepOnly([])
}

// How fast the open score is played, against its own tempo.
let speed = 1
const speedListeners = new Set<() => void>()

export function setSpeed(scale: number): void {
  speed = scale
  player.setTempoScale(scale)
  for (const listener of speedListeners) listener()
}

export function useSpeed(): number {
  return useSyncExternalStore(
    (listener) => {
      speedListeners.add(listener)
      return () => speedListeners.delete(listener)
    },
    () => speed,
  )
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

// The notes of one event, with where it is, when it starts, and the clef of
// its staff there.
export type NoteGroup = {
  at: EventRef
  time: StaffTime
  clef: Clef
  notes: Note[]
  // Everything struck when it is, by voice, which a guitar's notes are placed
  // with.
  among: Note[][]
}

// The notes sounding now while the score plays, as the score writes
// them, each event's notes together.
export function soundingEvents(): NoteGroup[] | undefined {
  if (!player.isPlaying) return undefined
  const { performance, position } = player.heard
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
    // A slash has no notes to show, though its chord sounds.
    const written = inVoice?.events[event]?.notes ?? []
    if (!staffMeasure || !inVoice || written.length === 0) continue
    const key = `${part}:${staff}:${measure}:${voice}:${event}`
    const clefs = clefsOfEvents(staffMeasure, inVoice)
    const entry = events.get(key) ?? {
      at: note.source,
      time: timeOf(score, note.source),
      clef: clefs[event] ?? staffMeasure.clef,
      notes: [],
      among: struckWith(staffMeasure, note.source),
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
  await playOn(alone, 0)
}

const AUDITION_SECONDS = 1.5

// Plays a few notes together once. The recordings of a sampled sound are not
// fetched for it: until they are here for another reason, the notes are in the
// app's own sound. What an imported one needs is in the browser, and is read.
async function playOnce(
  alone: Player,
  pitches: Pitch[],
  timbre: Timbre,
): Promise<void> {
  const notes = pitches.map((pitch) => ({
    start: 0,
    length: AUDITION_SECONDS,
    midi: midiNumber(pitch),
    ...timbre,
  }))
  if (isImported(timbre.sound) && !areReady(notes)) {
    expectSound()
    kept = [...kept, timbre.sound]
    await bringImported(notes)
  }
  await playAlone(alone, notes)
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
  void playOnce(auditions, notes, timbre)
}

// Plays a key of the piano keyboard, over the others that still sound.
export function soundKey(note: Pitch, timbre: Timbre): void {
  const midi = midiNumber(note)
  const key = keyPlayers.get(midi) ?? new Player()
  keyPlayers.set(midi, key)
  void playOnce(key, [note], timbre)
}

// The keys of an imported sound, or nothing where they can't be told. Bringing
// the sound says why.
async function keysOfImported(
  sound: ImportedSound,
): Promise<Range | undefined> {
  try {
    const { keysOf } = await loadSoundfonts()
    return await keysOf(sound)
  } catch (error) {
    refusalOf(error)
    return undefined
  }
}

// The phrase that shows a sound off: that of the instrument its recordings
// are of, or for an imported one, which can be of anything, of its part's, on
// the keys the sound has.
async function phraseIn({ sound, instrument }: Timbre) {
  const isOwn = !isImported(sound)
  const own = isOwn ? instrumentOf(sound) : instrument
  const keys = isOwn ? undefined : await keysOfImported(sound)
  return phraseOf(own, keys).map((note) => ({
    ...note,
    instrument: own,
    sound,
  }))
}

// Fetches what the sound that was just chosen for a part is played from.
export async function fetchSound(sound: Sound): Promise<void> {
  await bring([sound], [])
}

// Plays a short phrase in a sound, to hear it before it is chosen, once its
// recordings are here.
export async function hearSound(timbre: Timbre): Promise<void> {
  // Why it was not heard the last time may no longer be so.
  update((editor) => editor)
  expectSound()
  const { sound } = timbre
  const loading =
    isImported(sound) || areFetched([sound]) ? undefined : loadingNotice(sound)
  if (loading) update((editor) => refuse(editor, loading))
  const phrase = phraseIn(timbre)
  if (!(await bring([sound], phrase))) return
  if (loading && getEditor().notice === loading) update((editor) => editor)
  await playAlone(auditions, await phrase)
}
