// Playing music in: a take played to a click from a MIDI instrument or a
// microphone, and notes written one at a time from a MIDI instrument.

import { useSyncExternalStore } from 'react'
import {
  attackOf,
  hearingRange,
  LineTracker,
  takeBars,
  takeClick,
  takePlace,
  ticksPerSecond,
  type Cursor,
  type PlayedNote,
  type TakeGrid,
} from '@gakufu/core'
import { audioOutput, Click } from '@gakufu/playback'
import { refuseWhileViewing, toggleNotes } from './editor.ts'
import { playNote } from './entry.ts'
import {
  assumeDelay,
  delayOf,
  forgetDelays,
  hasMicrophone,
  keepDelay,
  lastMeasured,
  measureDelay,
  openMicrophone,
} from './microphone.ts'
import {
  hasMidi,
  knownInstruments,
  listenToMidi,
  type MidiInstrument,
  type MidiKey,
} from './midiInput.ts'
import { stopPlayback } from './playback.ts'
import { PlayInRefused, reasonFor } from './playInRefusal.ts'
import { getEditor, holdEditor, setEditor, update } from './store.ts'
import { takeStart, withTake, type TakeOf } from './take.ts'

export type PlayInChoices = {
  // 'microphone', or a MIDI instrument's id, or '' for every MIDI
  // instrument connected.
  source: string
  // To a click, or one note at a time with no click.
  way: 'time' | 'steps'
  // Quarter notes a minute.
  tempo: number
  grid: TakeGrid
  // How many measures are counted in.
  countIn: number
  // Whether the click goes on after the count.
  clickThrough: boolean
  // Whether a MIDI take is split between a piano's two staves.
  hands: 'staff' | 'hands'
}

export type PlayInState = {
  phase: 'idle' | 'starting' | 'measuring' | 'counting' | 'playing' | 'steps'
  // What went wrong, or what the owner should know, in plain words.
  message: string | undefined
  instruments: MidiInstrument[]
  // When the microphone's delay was last measured.
  delayMeasured: Date | undefined
}

export const MICROPHONE = 'microphone'
// What anything that would change the score is told during a take.
export const TAKING = 'Playing in: press Stop, or Escape, to end the take.'

const NO_MIDI =
  "This browser has no Web MIDI, so it can't hear a MIDI instrument. " +
  "Chrome and Edge have it, and Firefox on a computer; Safari doesn't. " +
  'The microphone works here.'
const NO_INSTRUMENT = 'No MIDI instrument is connected.'
const ANOTHER_INSTRUMENT =
  'The MIDI instrument you chose is no longer connected, but another is. ' +
  'Choose where the notes come from, then press Start again.'
const INSTRUMENT_GONE =
  'The MIDI instrument was disconnected, which ended playing in. What you ' +
  'played is kept.'
const IN_USE =
  "The MIDI instrument can't be opened: another program may be using it. " +
  'Close that program, then press Start again.'
const NO_MICROPHONE = "This browser can't open a microphone."
const MICROPHONE_GONE =
  'The microphone was disconnected, which ended playing in. What you ' +
  'played is kept.'
const NOT_HEARD =
  "The microphone didn't hear the clicks, as with headphones on, so the " +
  'notes are timed by how late the browser says its own sound is.'

function notHeard(names: string[]): string {
  return (
    `Not heard, as another program may be using it: ${names.join(', ')}. ` +
    'Every other instrument is.'
  )
}

// How often the notes played so far are written into the score.
const SHOW_MILLISECONDS = 250
// In steps, a key struck this long after the last one starts a new chord
// even with a key still down, since the message of a key let go can be
// lost.
const CHORD_MILLISECONDS = 2000

let state: PlayInState = {
  phase: 'idle',
  message: undefined,
  instruments: [],
  delayMeasured: lastMeasured(),
}
const listeners = new Set<() => void>()
// What is running, from Start being pressed until it ends. Aborting it ends
// it and lets go of all it opened: the microphone, the instrument, and the
// click. A take is written as it ends, unless its score has been closed.
let running: AbortController | undefined
const SCORE_CLOSED = 'The score was closed'
let playhead: (() => Cursor | undefined) | undefined

function set(change: Partial<PlayInState>): void {
  state = { ...state, ...change }
  for (const listener of listeners) listener()
}

export function usePlayIn(): PlayInState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

// Whether anything is running or starting.
export function isBusy(): boolean {
  return state.phase !== 'idle'
}

// Whether a take is starting, being counted in, or played, when nothing
// else may change the score.
export function isTaking(): boolean {
  return state.phase !== 'idle' && state.phase !== 'steps'
}

// Where a take being played is in the score now.
export function takePlayhead(): Cursor | undefined {
  return playhead?.()
}

// Lists the MIDI instruments when that takes no question to the owner.
export async function findInstruments(): Promise<void> {
  set({ instruments: await knownInstruments() })
}

// Forgets how late the microphone hears the speakers, so the next take
// measures it again.
export function forgetDelay(): void {
  forgetDelays()
  set({ message: undefined, delayMeasured: undefined })
}

// Ends a take or step entry, or keeps one that is starting from starting.
// A take's notes stay written.
export function stopPlayIn(): void {
  running?.abort()
}

// Ends what is running without touching the editor, for when the score
// is closed under it.
export function dropPlayIn(): void {
  running?.abort(SCORE_CLOSED)
  set({ message: undefined })
}

function ended(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve()
    signal.addEventListener('abort', () => resolve(), { once: true })
  })
}

// Starts what the panel has chosen, and settles when it has ended. It is
// called from Start being pressed, which is when the browser asks the owner
// for the instrument or the microphone.
export async function startPlayIn(choices: PlayInChoices): Promise<void> {
  if (running) return
  if (getEditor().mode.name === 'view') {
    update(refuseWhileViewing)
    return
  }
  const isMicrophone = choices.source === MICROPHONE
  if (!isMicrophone && !hasMidi()) {
    set({ message: NO_MIDI })
    return
  }
  if (isMicrophone && !hasMicrophone()) {
    set({ message: NO_MICROPHONE })
    return
  }
  const controller = new AbortController()
  const { signal } = controller
  running = controller
  set({ phase: 'starting', message: undefined })
  holdEditor(TAKING)
  stopPlayback()
  try {
    // The owner may stop it while the browser is still asking, which
    // nothing can call off. Whatever is opened after that sees the signal
    // and lets go at once.
    await Promise.race([begin(choices, signal), ended(signal)])
    await ended(signal)
  } catch (error) {
    set({ message: reasonFor(error) })
  } finally {
    controller.abort()
    running = undefined
    holdEditor(undefined)
    // What a refused edit was told is no longer so.
    if (signal.reason !== SCORE_CLOSED && getEditor().notice === TAKING) {
      update((editor) => editor)
    }
    set({ phase: 'idle' })
  }
}

function begin(choices: PlayInChoices, signal: AbortSignal): Promise<void> {
  if (choices.source === MICROPHONE) return takeFromMicrophone(choices, signal)
  return choices.way === 'steps'
    ? writeInSteps(choices, signal)
    : takeFromMidi(choices, signal)
}

// Listens to the instrument chosen. With none to hear, or once it is
// unplugged, playing in ends and says why. Of every instrument connected,
// those that can't be heard are named.
async function hearInstrument(
  source: string,
  key: (key: MidiKey) => void,
  signal: AbortSignal,
): Promise<void> {
  const gone = (instruments: MidiInstrument[]) => {
    set({ message: INSTRUMENT_GONE, instruments })
    stopPlayIn()
  }
  const id = source === '' ? undefined : source
  const { instruments, listening, unopened } = await listenToMidi(
    id,
    { key, gone },
    signal,
  )
  set({ instruments })
  if (listening > 0) {
    if (unopened.length > 0) set({ message: notHeard(unopened) })
    return
  }
  if (unopened.length > 0) throw new PlayInRefused(IN_USE)
  throw new PlayInRefused(
    instruments.length === 0 ? NO_INSTRUMENT : ANOTHER_INSTRUMENT,
  )
}

async function writeInSteps(
  { source }: PlayInChoices,
  signal: AbortSignal,
): Promise<void> {
  const held = new Set<number>()
  let struck = 0
  const onKey = ({ midi, isDown, time }: MidiKey) => {
    held.delete(midi)
    if (!isDown) return
    if (time - struck > CHORD_MILLISECONDS) held.clear()
    // A key struck while another is down is part of its chord.
    update((editor) => playNote(editor, midi, held.size > 0))
    held.add(midi)
    struck = time
  }
  await hearInstrument(source, onKey, signal)
  // The score is written with the keys and the editing bar as well.
  holdEditor(undefined)
  update((editor) =>
    editor.mode.name === 'notes' ? editor : toggleNotes(editor),
  )
  set({ phase: 'steps' })
}

// The audio clock's time of the sound the player hears at a moment of
// the page's clock: a key is struck to the click as it is heard, which
// is a little after the audio clock played it.
function heardAt(context: AudioContext, pageTime: number): number {
  const { contextTime, performanceTime } = context.getOutputTimestamp()
  if (contextTime === undefined || performanceTime === undefined) {
    return context.currentTime
  }
  return contextTime + (pageTime - performanceTime) / 1000
}

async function takeFromMidi(
  choices: PlayInChoices,
  signal: AbortSignal,
): Promise<void> {
  const { context } = audioOutput()
  // Sound is turned on while the press of Start still counts as the
  // owner's, before the browser asks about the instrument.
  void context.resume()
  const notes: { midi: number; start: number; end: number | undefined }[] = []
  const onKey = ({ midi, isDown, time }: MidiKey) => {
    const heard = heardAt(context, time)
    const held = notes.findLast(
      (note) => note.midi === midi && note.end === undefined,
    )
    if (held) held.end = heard
    if (isDown) notes.push({ midi, start: heard, end: undefined })
  }
  await hearInstrument(choices.source, onKey, signal)
  // A key still down has sounded until now.
  const played = (now: number) =>
    notes.map((note) => ({ ...note, end: note.end ?? now }))
  await runTake(choices, { takeOf: choices.hands, notes: played }, signal)
}

async function takeFromMicrophone(
  choices: PlayInChoices,
  signal: AbortSignal,
): Promise<void> {
  const { context } = audioOutput()
  const editor = getEditor()
  const part = editor.score.parts[takeStart(editor).part]
  if (!part) throw new Error('The take starts in no part of the score')
  await context.resume()
  const gone = () => {
    set({ message: MICROPHONE_GONE })
    stopPlayIn()
  }
  const microphone = await openMicrophone(context, gone, signal)
  const { devices } = microphone
  if (delayOf(devices) === undefined) {
    set({ phase: 'measuring' })
    const measured = await measureDelay(context, microphone, signal)
    if (measured === undefined) {
      // A browser without that figure is taken to be on time.
      assumeDelay(devices, context.outputLatency ?? 0)
      set({ message: NOT_HEARD })
    } else {
      keepDelay(devices, measured)
      set({ delayMeasured: lastMeasured() })
    }
  }
  const late = delayOf(devices) ?? 0
  const tracker = new LineTracker({
    sampleRate: context.sampleRate,
    ...hearingRange(part),
    attack: attackOf(part),
  })
  let from: number | undefined
  microphone.hearWith((samples, time) => {
    from ??= time
    tracker.hear(samples)
  })
  const notes = () => {
    const first = (from ?? 0) - late
    return tracker.notes.map(({ midi, start, end }) => ({
      midi,
      start: first + start,
      end: first + end,
    }))
  }
  await runTake(choices, { takeOf: 'line', notes }, signal)
}

// What hears the player during a take. Its notes' times are on the audio
// clock, as the player heard the click when playing them.
type Ear = { takeOf: TakeOf; notes: (now: number) => PlayedNote[] }

// Counts in, then writes what the ear hears into the score as it is
// played, from the editor as it was at the start, so the whole take is
// one change. It settles once the take runs, which it does until the
// signal is aborted.
async function runTake(
  choices: PlayInChoices,
  ear: Ear,
  signal: AbortSignal,
): Promise<void> {
  const { context } = audioOutput()
  const base = getEditor()
  const at = takeStart(base)
  const { tempo, grid, clickThrough } = choices
  const { start, between } = takeClick(base.score, at.measure, choices)
  const click = new Click()
  const downbeat = await click.start(
    (from, to) =>
      between(from, to).filter(({ time }) => clickThrough || time < 0),
    start,
    signal,
  )
  const write = () => {
    const notes = ear.notes(context.currentTime).map((note) => ({
      midi: note.midi,
      start: note.start - downbeat,
      end: note.end - downbeat,
    }))
    const taken = withTake(base, { notes, tempo, grid }, ear.takeOf)
    // What a refused edit was told stays for as long as the take.
    const isTold = getEditor().notice === TAKING
    setEditor(isTold ? { ...taken, notice: TAKING } : taken)
  }
  const timer = setInterval(() => {
    set({ phase: (click.time ?? 0) < 0 ? 'counting' : 'playing' })
    write()
  }, SHOW_MILLISECONDS)
  set({ phase: 'counting' })
  playhead = () => {
    const tick = Math.max(0, click.time ?? 0) * ticksPerSecond(tempo)
    const bars = takeBars(base.score, at.measure, tick + 1)
    const place = takePlace(bars, tick)
    const measure = at.measure + place.measure
    return measure < getEditor().score.measures.length
      ? { ...at, measure, tick: place.tick }
      : undefined
  }
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    playhead = undefined
    if (signal.reason !== SCORE_CLOSED) write()
  })
}
