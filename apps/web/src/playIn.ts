// Playing music in: a take played to a click from a MIDI instrument or a
// microphone, written as it is played or recorded and written afterwards,
// and notes written one at a time from a MIDI instrument.

import {
  attackOf,
  hearingRange,
  LineTracker,
  type PlayedNote,
  type TakeGrid,
} from '@gakufu/core'
import { expectSound, turnOn, type Output } from '@gakufu/playback'
import { refuseWhileViewing } from './editor.ts'
import { toggleNotes } from './modes.ts'
import { playNote } from './entry.ts'
import { forgetDelays, hasMicrophone, openMicrophone } from './microphone.ts'
import {
  hasMidi,
  knownInstruments,
  listenToMidi,
  type MidiInstrument,
  type MidiKey,
} from './midiInput.ts'
import { stopPlayback } from './playback.ts'
import {
  ANOTHER_INSTRUMENT,
  IN_USE,
  INSTRUMENT_GONE,
  MICROPHONE_GONE,
  NO_INSTRUMENT,
  NO_MICROPHONE,
  NO_MIDI,
  notHeard,
  PlayInRefused,
  reasonFor,
  TAKING,
} from './playInRefusal.ts'
import {
  isHearing,
  isWritingDown,
  sayRefusal,
  setPlayIn,
} from './playInState.ts'
import {
  countIn,
  delayThrough,
  ended,
  endWhenStill,
  SHOW_MILLISECONDS,
  showTake,
} from './playInTake.ts'
import { takeFromRecording } from './recordedTake.ts'
import { getEditor, holdEditor, isHeld, update } from './store.ts'
import { keepVerseText } from './verseText.ts'
import { takeStart, type TakeOf } from './take.ts'
import { inWords } from './pointer.ts'

export type PlayInChoices = {
  // 'microphone' for one line as it is played, 'recording' for chords
  // from a recording, or a MIDI instrument's id, or '' for every MIDI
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
  // Whether a take with chords is split between a piano's two staves.
  hands: 'staff' | 'hands'
}

export const MICROPHONE = 'microphone'
export const RECORDING = 'recording'

// In steps, a key struck this long after the last one starts a new chord
// even with a key still down, since the message of a key let go can be
// lost.
const CHORD_MILLISECONDS = 2000

// What is running, from Start being pressed until it ends. Aborting it ends
// it and lets go of all it opened: the microphone, the instrument, the
// click, and the transcriber. A take written as it is played is kept as
// it ends, unless its score has been closed; a recording is dropped.
let running: AbortController | undefined
// The recording of a take that is recorded. Aborting it ends the
// recording, and the take goes on to be transcribed and written.
let recording: AbortController | undefined
const SCORE_CLOSED = 'The score was closed'

// Lists the MIDI instruments when that takes no question to the user.
export async function findInstruments(): Promise<void> {
  setPlayIn({ instruments: await knownInstruments() })
}

// Forgets how late the microphone hears the speakers, so the next take
// measures it again.
export function forgetDelay(): void {
  forgetDelays()
  setPlayIn({ message: undefined, delayMeasured: undefined })
}

// Ends a take or step entry, or keeps one that is starting from starting.
// A take's notes stay written, and a recording goes on to be transcribed
// and written. One that is being transcribed has ended already, and
// nothing but `cancelPlayIn` drops it.
export function stopPlayIn(): void {
  if (isWritingDown()) return
  if (recording && isHearing()) recording.abort()
  else running?.abort()
}

// Ends what is running at once. What is written stays; a recording, or
// one being transcribed, is dropped with nothing written.
export function cancelPlayIn(): void {
  running?.abort()
}

// Ends what is running without touching the editor, for when the score
// is closed under it.
export function dropPlayIn(): void {
  running?.abort(SCORE_CLOSED)
  setPlayIn({ message: undefined })
}

// Starts what the panel has chosen, and settles when it has ended. It is
// called from Start being pressed, which is when the browser asks the user
// for the instrument or the microphone.
export async function startPlayIn(choices: PlayInChoices): Promise<void> {
  if (running) return
  // The open score is about to be another device's.
  if (isHeld()) {
    update((editor) => editor)
    return
  }
  if (getEditor().mode.name === 'view') {
    update(refuseWhileViewing)
    return
  }
  const isMicrophone =
    choices.source === MICROPHONE || choices.source === RECORDING
  if (!isMicrophone && !hasMidi()) {
    setPlayIn({ message: NO_MIDI })
    return
  }
  if (isMicrophone && !hasMicrophone()) {
    setPlayIn({ message: NO_MICROPHONE })
    return
  }
  const controller = new AbortController()
  const { signal } = controller
  running = controller
  setPlayIn({ phase: 'starting', message: undefined })
  // A take is written over the score as it is now, so the words of an open
  // text are in it first.
  update(keepVerseText)
  holdEditor(inWords(TAKING))
  stopPlayback()
  try {
    // The user may stop it while the browser is still asking, which
    // nothing can call off. Whatever is opened after that sees the signal
    // and lets go at once.
    await Promise.race([begin(choices, signal), ended(signal)])
    await ended(signal)
  } catch (error) {
    sayRefusal(reasonFor(error))
  } finally {
    controller.abort()
    running = undefined
    recording = undefined
    holdEditor(undefined)
    setPlayIn({ phase: 'idle' })
  }
}

function begin(choices: PlayInChoices, signal: AbortSignal): Promise<void> {
  if (choices.source === MICROPHONE) return takeFromMicrophone(choices, signal)
  if (choices.source === RECORDING) {
    recording = new AbortController()
    // Once it is written, the take is over.
    return takeFromRecording(
      choices,
      signal,
      recording.signal,
      stopPlayIn,
    ).then(cancelPlayIn)
  }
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
    setPlayIn({ message: INSTRUMENT_GONE, instruments })
    stopPlayIn()
  }
  const id = source === '' ? undefined : source
  const { instruments, listening, unopened } = await listenToMidi(
    id,
    { key, gone },
    signal,
  )
  setPlayIn({ instruments })
  if (listening > 0) {
    if (unopened.length > 0) setPlayIn({ message: notHeard(unopened) })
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
  setPlayIn({ phase: 'steps' })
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
  // Sound is turned on while the press of Start still counts as the
  // user's, before the browser asks about the instrument. Why it can't
  // be is said when the click is to start.
  expectSound()
  let output: Output | undefined
  const notes: { midi: number; start: number; end: number | undefined }[] = []
  const onKey = ({ midi, isDown, time }: MidiKey) => {
    // Nothing is played to a click that is not there yet.
    if (!output) return
    const heard = heardAt(output.context, time)
    const held = notes.findLast(
      (note) => note.midi === midi && note.end === undefined,
    )
    if (held) held.end = heard
    if (isDown) notes.push({ midi, start: heard, end: undefined })
  }
  await hearInstrument(choices.source, onKey, signal)
  output = await turnOn()
  signal.throwIfAborted()
  // A key still down has sounded until now.
  const played = (now: number) =>
    notes.map((note) => ({ ...note, end: note.end ?? now }))
  const ear = { output, takeOf: choices.hands, notes: played }
  await runTake(choices, ear, signal)
}

async function takeFromMicrophone(
  choices: PlayInChoices,
  signal: AbortSignal,
): Promise<void> {
  const editor = getEditor()
  const part = editor.score.parts[takeStart(editor).part]
  if (!part) throw new Error('The take starts in no part of the score')
  await turnOn()
  const gone = () => {
    setPlayIn({ message: MICROPHONE_GONE })
    stopPlayIn()
  }
  const microphone = await openMicrophone(gone, signal)
  const { output } = microphone
  const late = await delayThrough(microphone, signal)
  const tracker = new LineTracker({
    sampleRate: output.context.sampleRate,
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
  await runTake(choices, { output, takeOf: 'line', notes }, signal)
}

// What hears the player during a take. Its notes' times are on the audio
// clock, as the player heard the click when playing them.
type Ear = {
  output: Output
  takeOf: TakeOf
  notes: (now: number) => PlayedNote[]
}

// Counts in, then writes what the ear hears into the score as it is
// played. It settles once the take runs, which it does until the signal
// is aborted.
async function runTake(
  choices: PlayInChoices,
  ear: Ear,
  signal: AbortSignal,
): Promise<void> {
  const { output } = ear
  const base = getEditor()
  const { tempo, grid } = choices
  endWhenStill(output, stopPlayIn, signal)
  const downbeat = countIn(output, choices, base, 'playing', signal)
  const write = () => {
    const notes = ear.notes(output.context.currentTime).map((note) => ({
      midi: note.midi,
      start: note.start - downbeat,
      end: note.end - downbeat,
    }))
    showTake(base, { notes, tempo, grid }, ear.takeOf)
  }
  const timer = setInterval(write, SHOW_MILLISECONDS)
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    if (signal.reason !== SCORE_CLOSED) write()
  })
}
