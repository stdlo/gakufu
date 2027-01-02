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
  type Performance,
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
  isImported,
  noteSound,
  Player,
  soundName,
} from '@gakufu/playback'
import type { Range } from '@gakufu/soundfont'
import { withSlashChords } from '@gakufu/theory'
import { useSyncExternalStore } from 'react'
import { refuse, selected, type Editor } from './editor.ts'
import { timeOf } from './hands.ts'
import { loadSoundfonts } from './lazy.ts'
import { endRepeating, startRepeating } from './passage.ts'
import { phraseOf } from './phrases.ts'
import { SLOW, STOPPED, whyNoSound } from './soundNotices.ts'
import { instrumentOf, notLoadedNotice, type AnySound } from './sounds.ts'
import {
  bring,
  keepOnly,
  keepToo,
  letGoSoon,
  needNoWait,
  readyAhead,
  refusalOf,
  tellLoading,
  waitFor,
  type Wanted,
} from './soundsReady.ts'
import { getEditor, isHeld, onChange, update } from './store.ts'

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
let performed: AnySound[] = []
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

// What was last said of sounds that are on their way.
let saidOfSounds: string | undefined

// Says how it stands with sounds that are waited for, or with nothing takes
// that back, unless something else has been said since.
function sayOfSounds(notice: string | undefined): void {
  const { notice: now } = getEditor()
  const isTakenBack = notice === undefined
  if (now === notice || (isTakenBack && now !== saidOfSounds)) return
  saidOfSounds = notice
  update((editor) => (isTakenBack ? editor : refuse(editor, notice)))
}

// What waits to be played until its sounds are ready, and calls that off.
let waiting: AbortController | undefined
const waitingListeners = new Set<() => void>()

function setWaiting(wait: AbortController | undefined): void {
  waiting = wait
  for (const listener of waitingListeners) listener()
}

function stopWaiting(): void {
  if (!waiting) return
  waiting.abort()
  setWaiting(undefined)
  sayOfSounds(undefined)
}

// Why the app's own sound stands in for some of the passage that repeats, as it
// was last said.
let standsIn: string | undefined

// Plays what is loaded, once its sounds are ready or have been waited for long
// enough. Whatever sound it starts in, it keeps.
async function begin(from?: number, countIn?: ClickBeat[]): Promise<void> {
  const { notes } = player.heard.performance
  if (!areReady(notes)) {
    // The press that asked for it is over by the time they are.
    expectSound()
    keepToo(performed)
    const wait = new AbortController()
    setWaiting(wait)
    const wanted = { sounds: performed, notes }
    standsIn = await waitFor(wanted, sayOfSounds, wait.signal)
    if (wait.signal.aborted) return
    setWaiting(undefined)
    sayOfSounds(standsIn)
  }
  await playOn(player, from, countIn)
}

// Whether the score is playing, or is about to once its sounds are ready.
export function isPlaying(): boolean {
  return player.isPlaying || waiting !== undefined
}

// Whether the score is playing, for whatever shows that. It also changes
// by itself, when the score reaches its end.
export function usePlaying(): boolean {
  return useSyncExternalStore(
    (listener) => player.onPlayingChange(listener),
    () => player.isPlaying,
  )
}

// Whether the score waits for its sounds before it plays.
export function useWaiting(): boolean {
  return useSyncExternalStore(
    (listener) => {
      waitingListeners.add(listener)
      return () => waitingListeners.delete(listener)
    },
    () => waiting !== undefined,
  )
}

// Plays from the first selected note, or pauses. After a pause with nothing
// changed, it carries on from where it stopped. A passage that repeats is
// ended by the same press, and goes on only where the sound was taken from
// it. While it waits for its sounds, the press calls that off.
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
  if (waiting) {
    noteSound('Play called off')
    if (repeated) stopPlayback()
    else stopWaiting()
    return
  }
  noteSound('Play pressed')
  const { performance, position } = player.heard
  const hasMore = position < performance.length
  if (paused?.score === score && paused.selection === selection && hasMore) {
    void begin()
  } else {
    stopPlayback()
    const whole = performScore(withSlashChords(score))
    performed = score.parts.map(soundOf)
    player.load(whole)
    const [first] = selected(getEditor())
    const from = first && timeOfEvent(score, whole, first)
    void begin(from ?? 0)
  }
}

// Plays the selected notes or measures round and round, or with one note
// selected its measure, until it is pressed again or playing is ended in any
// other way.
export function toggleRepeating(): void {
  if (repeated && isPlaying()) {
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
  void begin(0, countsIn ? beatsBefore(score, passage) : [])
}

// Has a passage that was changed heard from its next round, once what that is
// played from is ready: until then the rounds go on as they were.
async function changeRound(round: Performance): Promise<void> {
  if (!areReady(round.notes)) {
    const mine = repeated
    const sounds = getEditor().score.parts.map(soundOf)
    performed = [...new Set([...performed, ...sounds])]
    keepToo(performed)
    const wanted = { sounds, notes: round.notes }
    const notice = await waitFor(wanted)
    if (repeated !== mine) return
    if (notice !== standsIn) sayOfSounds(notice)
    standsIn = notice
  }
  player.changePassage(round)
}

// What is changed in the passage that repeats, or where its ends are, is
// heard from its next round.
onChange(() => {
  if (!repeated) return
  const { score, passage } = getEditor()
  if (!passage) return
  if (score === repeated.score && passage === repeated.passage) return
  repeated = { score, passage }
  void changeRound(performPassage(withSlashChords(score), passage))
})

// The open score, whose sounds are kept ready.
let readied: Score | undefined

// Gets the sounds of the open score ready to be played, and again whenever a
// part is given another, by whatever changes it.
export function openPlayback(): void {
  readied = undefined
  readyOpen()
}

function readyOpen(): void {
  const { score } = getEditor()
  const sounds = score.parts.map(soundOf)
  const before = readied?.parts.map(soundOf).map(soundName)
  readied = score
  if (before?.join() === sounds.map(soundName).join()) return
  void readyAhead(
    isPlaying() ? [...sounds, ...performed] : sounds,
    () => performScore(withSlashChords(score)).notes,
  )
}

onChange(() => {
  if (readied && getEditor().score !== readied) readyOpen()
})

// Stops, and keeps the speed chosen for the score.
export function stopPlayback(): void {
  stopWaiting()
  player.stop()
  paused = undefined
  if (!repeated) return
  repeated = undefined
  update(endRepeating)
}

// Stops for good, as its score is closed. The next one starts at its own
// speed, and in the same sounds with no wait.
export function closePlayback(): void {
  stopPlayback()
  readied = undefined
  hearing?.abort()
  auditions.stop()
  for (const key of keyPlayers.values()) key.stop()
  setSpeed(1)
  countsIn = false
  letGoSoon()
}

// How fast the open score is played, against its own tempo.
let speed = 1
const speedListeners = new Set<() => void>()

export function setSpeed(scale: number): void {
  speed = scale
  player.setTempoScale(scale)
  for (const listener of speedListeners) listener()
}

export function speedNow(): number {
  return speed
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

export function isCountedIn(): boolean {
  return countsIn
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

// What is waited for to be heard by itself. Only the last thing asked for is
// heard, so that what was pressed meanwhile does not all sound together.
let hearing: AbortController | undefined

function hearNext(): AbortSignal {
  if (hearing) {
    hearing.abort()
    sayOfSounds(undefined)
  }
  hearing = new AbortController()
  return hearing.signal
}

// Plays a few notes together once, when their sound is ready. For one that has
// kept a note waiting too long already, the app's own stands in at once.
async function playOnce(
  alone: Player,
  pitches: Pitch[],
  timbre: Timbre,
  velocity?: number,
): Promise<void> {
  const signal = hearNext()
  const notes = pitches.map((pitch) => ({
    start: 0,
    length: AUDITION_SECONDS,
    midi: midiNumber(pitch),
    ...(velocity !== undefined && { velocity }),
    ...timbre,
  }))
  if (!needNoWait(notes)) {
    expectSound()
    const sounds = [timbre.sound]
    keepToo(sounds)
    const notice = await waitFor({ sounds, notes }, sayOfSounds, signal)
    if (signal.aborted) return
    sayOfSounds(notice)
  }
  await playAlone(alone, notes)
}

// What notes that are no score's are played in.
export type Timbre = {
  sound: AnySound
  // The one its part is for, whose own sound stands in for one that is not
  // here.
  instrument: Instrument
}

// Plays a chord from the chord panel, or a note that is being moved, in the
// sound of its part, in place of the one before. `velocity` is how hard, of 127.
export function audition(
  notes: Pitch[],
  timbre: Timbre,
  velocity?: number,
): void {
  void playOnce(auditions, notes, timbre, velocity)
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

// Brings the recordings of a sound that is chosen, or to be heard, and says why
// where they can't be. Settles with whether its notes can be heard and are still
// wanted: the app's own sound stands in for a soundfont that is not here. The
// recordings of sounds that are neither this one, nor a part's, nor playing now
// are let go of.
async function bringChosen(
  sound: AnySound,
  notes: Wanted['notes'],
  signal: AbortSignal,
): Promise<boolean> {
  const parts = getEditor().score.parts.map(soundOf)
  keepOnly([sound, ...parts, ...(isPlaying() ? performed : [])])
  // A soundfont's recordings make room for others, but not those that sound now.
  const { notes: playing } = player.heard.performance
  const heard = player.isPlaying && areReady(playing) ? playing : []
  const needed = Promise.resolve(notes).then((own) => [...own, ...heard])
  const wanted = { sounds: [sound], notes: needed }
  const { unfetched, refusal } = await bring(wanted)
  if (signal.aborted) return false
  if (unfetched.length > 0) {
    sayOfSounds(notLoadedNotice(unfetched))
    return false
  }
  if (refusal) sayOfSounds(refusal.why)
  return !refusal || refusal.isMissing === true
}

// Fetches what the sound that was just chosen for a part is played from.
export async function fetchSound(sound: Sound): Promise<void> {
  await bringChosen(sound, [], hearNext())
}

// Plays a short phrase in a sound, to hear it before it is chosen, once its
// recordings are here, however long they take: no other sound can stand in for
// one that is being listened to.
export async function hearSound(timbre: Timbre): Promise<void> {
  const signal = hearNext()
  // Why it was not heard the last time may no longer be so.
  update((editor) => editor)
  expectSound()
  const { sound } = timbre
  const phrase = phraseIn(timbre)
  const loaded = new AbortController()
  if (!isImported(sound) && !areFetched([sound])) {
    const until = AbortSignal.any([loaded.signal, signal])
    tellLoading([sound], sayOfSounds, until)
  }
  const canBeHeard = await bringChosen(sound, phrase, signal)
  loaded.abort()
  if (!canBeHeard) return
  // A soundfont that is not here is told of as the app's own plays.
  if (!isImported(sound)) sayOfSounds(undefined)
  await playAlone(auditions, await phrase)
}
