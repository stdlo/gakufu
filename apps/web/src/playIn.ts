// Playing music in: a take played to a click from a MIDI instrument or a
// microphone, and notes written one at a time from a MIDI instrument.

import { useSyncExternalStore } from 'react'
import {
  attackOf,
  clickDelay,
  hearingRange,
  LineTracker,
  LONGEST_DELAY_SECONDS,
  measureTicks,
  takeBars,
  takeBeats,
  takePlace,
  ticksPerSecond,
  type Cursor,
  type PlayedNote,
  type TakeGrid,
} from '@gakufu/core'
import { audioOutput, Click, type ClickBeat } from '@gakufu/playback'
import { refuseWhileViewing, toggleEntry, type Editor } from './editor.ts'
import { playNote } from './entry.ts'
import {
  hasMicrophone,
  keepDelay,
  openMicrophone,
  storedDelay,
} from './microphone.ts'
import {
  hasMidi,
  knownInstruments,
  listenToMidi,
  type MidiInstrument,
} from './midiInput.ts'
import { stopPlayback } from './playback.ts'
import { getEditor, setEditor, update } from './store.ts'
import { takeStart, withTake } from './take.ts'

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
}

export type PlayInState = {
  phase: 'idle' | 'starting' | 'counting' | 'playing' | 'steps'
  // What went wrong, or what the owner should know, in plain words.
  message: string | undefined
  instruments: MidiInstrument[]
}

export const MICROPHONE = 'microphone'

const NO_MIDI =
  "This browser has no Web MIDI, so it can't hear a MIDI instrument. " +
  "Chrome and Edge have it, and Firefox on a computer; Safari doesn't. " +
  'The microphone works here.'
const NO_INSTRUMENT = 'No MIDI instrument is connected.'
const NO_MICROPHONE = "This browser can't open a microphone."
const REFUSED =
  "The browser didn't allow it. Allow it for this site in the browser's " +
  'settings, then press Start again.'
const NOT_FOUND = 'No microphone was found.'
const MEASURING =
  'Measuring how late the microphone hears the speakers: four clicks.'
const NOT_HEARD =
  "The microphone didn't hear the clicks, as with headphones on, so the " +
  'notes are timed by how late the browser says its own sound is.'

// How often the notes played so far are written into the score.
const SHOW_MILLISECONDS = 250
// The clicks of the delay test, in seconds from its start.
const TEST_CLICKS = [0.5, 1, 1.5, 2]

let state: PlayInState = { phase: 'idle', message: undefined, instruments: [] }
const listeners = new Set<() => void>()
// Ends what is running. A take is written as it ends, unless dropped.
let end: ((isDropped: boolean) => void) | undefined
let playhead: (() => Cursor | undefined) | undefined
const click = new Click()
// How late the browser says its sound is, used for this visit when the
// delay test hears nothing.
let unheardDelay: number | undefined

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

// Whether a take is being counted in or played, when nothing else may
// change the score.
export function isTaking(): boolean {
  return state.phase === 'counting' || state.phase === 'playing'
}

// Where a take being played is in the score now.
export function takePlayhead(): Cursor | undefined {
  return playhead?.()
}

// Lists the MIDI instruments when that takes no question to the owner.
export async function findInstruments(): Promise<void> {
  set({ instruments: await knownInstruments() })
}

// Why a browser's refusal happened, in plain words. Anything else that
// went wrong is not a refusal, and is thrown on.
function reasonFor(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return NOT_FOUND
  }
  if (error instanceof DOMException) return REFUSED
  throw error
}

// Ends a take or step entry. A take's notes stay written.
export function stopPlayIn(): void {
  end?.(false)
}

// Ends what is running without touching the editor, for when the score
// is closed under it.
export function dropPlayIn(): void {
  end?.(true)
}

// Starts what the panel has chosen. It is called from Start being
// pressed, which is when the browser asks the owner for the instrument
// or the microphone.
export async function startPlayIn(choices: PlayInChoices): Promise<void> {
  if (state.phase !== 'idle') return
  if (getEditor().mode === 'view') {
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
  set({ phase: 'starting', message: undefined })
  stopPlayback()
  try {
    if (isMicrophone) await takeFromMicrophone(choices)
    else if (choices.way === 'steps') await writeInSteps(choices)
    else await takeFromMidi(choices)
    // With no instrument to hear, nothing was started.
    if (!end) set({ phase: 'idle' })
  } catch (error) {
    click.stop()
    set({ phase: 'idle' })
    set({ message: reasonFor(error) })
  }
}

async function writeInSteps({ source }: PlayInChoices): Promise<void> {
  const held = new Set<number>()
  const { instruments, stop } = await listenToMidi(
    source === '' ? undefined : source,
    ({ midi, isDown }) => {
      if (!isDown) {
        held.delete(midi)
        return
      }
      // A key struck while another is down is part of its chord.
      update((editor) => playNote(editor, midi, held.size > 0))
      held.add(midi)
    },
  )
  if (instruments.length === 0) {
    stop()
    set({ message: NO_INSTRUMENT, instruments })
    return
  }
  update((editor) => (editor.mode === 'entry' ? editor : toggleEntry(editor)))
  set({ phase: 'steps', instruments })
  end = () => {
    end = undefined
    stop()
    set({ phase: 'idle' })
  }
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

async function takeFromMidi(choices: PlayInChoices): Promise<void> {
  const { context } = audioOutput()
  // Sound is turned on while the press of Start still counts as the
  // owner's, before the browser asks about the instrument.
  void context.resume()
  const notes: { midi: number; start: number; end: number | undefined }[] = []
  const { instruments, stop } = await listenToMidi(
    choices.source === '' ? undefined : choices.source,
    ({ midi, isDown, time }) => {
      const heard = heardAt(context, time)
      const held = notes.findLast(
        (note) => note.midi === midi && note.end === undefined,
      )
      if (held) held.end = heard
      if (isDown) notes.push({ midi, start: heard, end: undefined })
    },
  )
  if (instruments.length === 0) {
    stop()
    set({ message: NO_INSTRUMENT, instruments })
    return
  }
  set({ instruments })
  try {
    await runTake(choices, {
      isOneLine: false,
      // A key still down has sounded until now.
      notes: (now) => notes.map((note) => ({ ...note, end: note.end ?? now })),
      close: stop,
    })
  } catch (error) {
    stop()
    throw error
  }
}

// Forgets how late the microphone hears the speakers, so the next take
// measures it again.
export function forgetDelay(): void {
  keepDelay(undefined)
  unheardDelay = undefined
  set({ message: undefined })
}

// Plays four clicks and listens for them: the seconds between the audio
// clock playing a sound and the microphone's samples holding it, or
// nothing when they aren't heard.
async function measureDelay(
  context: AudioContext,
  recording: { from: number; pieces: Float32Array[] },
): Promise<number | undefined> {
  const started = await click.start(
    (from, to) =>
      TEST_CLICKS.filter((time) => time >= from && time < to).map((time) => ({
        time,
        isDownbeat: false,
      })),
    0,
  )
  const last = TEST_CLICKS.at(-1) ?? 0
  await new Promise((resolve) =>
    setTimeout(resolve, (last + LONGEST_DELAY_SECONDS + 0.3) * 1000),
  )
  click.stop()
  const length = recording.pieces.reduce((sum, piece) => sum + piece.length, 0)
  const recorded = new Float32Array(length)
  let filled = 0
  for (const piece of recording.pieces) {
    recorded.set(piece, filled)
    filled += piece.length
  }
  return clickDelay(
    recorded,
    context.sampleRate,
    TEST_CLICKS.map((time) => started + time - recording.from),
  )
}

async function takeFromMicrophone(choices: PlayInChoices): Promise<void> {
  const { context } = audioOutput()
  const editor = getEditor()
  const part = editor.score.parts[takeStart(editor).part]
  if (!part) return
  await context.resume()
  const tracker = new LineTracker({
    sampleRate: context.sampleRate,
    ...hearingRange(part),
    attack: attackOf(part),
  })
  // The samples go to the delay test while it runs, and to the tracker
  // from then on.
  const recording = { from: 0, pieces: [] as Float32Array[] }
  let tracked: { from: number } | undefined
  let isMeasuring = storedDelay() === undefined && unheardDelay === undefined
  const microphone = await openMicrophone(context, (samples, time) => {
    if (isMeasuring) {
      if (recording.pieces.length === 0) recording.from = time
      recording.pieces.push(samples)
      return
    }
    tracked ??= { from: time }
    tracker.hear(samples)
  })
  try {
    if (isMeasuring) {
      set({ message: MEASURING })
      const measured = await measureDelay(context, recording)
      if (measured === undefined) unheardDelay = context.outputLatency
      else keepDelay(measured)
      set({ message: measured === undefined ? NOT_HEARD : undefined })
      isMeasuring = false
      recording.pieces = []
    }
    const late = storedDelay() ?? unheardDelay ?? 0
    await runTake(choices, {
      isOneLine: true,
      notes: () => {
        const from = (tracked?.from ?? 0) - late
        return tracker.notes.map(({ midi, start, end }) => ({
          midi,
          start: from + start,
          end: from + end,
        }))
      },
      close: () => microphone.stop(),
    })
  } catch (error) {
    microphone.stop()
    throw error
  }
}

// What hears the player during a take. Its notes' times are on the audio
// clock, as the player heard the click when playing them.
type Ear = {
  isOneLine: boolean
  notes: (now: number) => PlayedNote[]
  close: () => void
}

// Counts in, then writes what the ear hears into the score as it is
// played, from the editor as it was at the start, so the whole take is
// one change.
async function runTake(choices: PlayInChoices, ear: Ear): Promise<void> {
  const { context } = audioOutput()
  const base: Editor = getEditor()
  const at = takeStart(base)
  const { tempo, grid } = choices
  const perSecond = ticksPerSecond(tempo)
  const [first] = takeBars(base.score, at.measure, 0)
  if (!first) return
  const counted = (choices.countIn * measureTicks(first.time)) / perSecond
  const beats = (from: number, to: number): ClickBeat[] =>
    takeBeats(
      takeBars(base.score, at.measure, to * perSecond),
      choices.countIn,
      from * perSecond,
      to * perSecond,
    )
      .filter(({ tick }) => choices.clickThrough || tick < 0)
      .map(({ tick, isDownbeat }) => ({ time: tick / perSecond, isDownbeat }))
  const downbeat = await click.start(beats, -counted)
  const written = (): Editor => {
    const notes = ear
      .notes(context.currentTime)
      .map(({ midi, start, end }) => ({
        midi,
        start: start - downbeat,
        end: end - downbeat,
      }))
    return withTake(base, { notes, tempo, grid }, ear.isOneLine)
  }
  const show = () => {
    set({ phase: (click.time ?? 0) < 0 ? 'counting' : 'playing' })
    setEditor(written())
  }
  const timer = setInterval(show, SHOW_MILLISECONDS)
  set({ phase: 'counting' })
  playhead = () => {
    const tick = Math.max(0, click.time ?? 0) * perSecond
    const bars = takeBars(base.score, at.measure, tick + 1)
    const place = takePlace(bars, tick)
    const measure = at.measure + place.measure
    return measure < getEditor().score.measures.length
      ? { ...at, measure, tick: place.tick }
      : undefined
  }
  end = (isDropped) => {
    end = undefined
    playhead = undefined
    clearInterval(timer)
    if (!isDropped) setEditor(written())
    click.stop()
    ear.close()
    set({ phase: 'idle' })
  }
}
