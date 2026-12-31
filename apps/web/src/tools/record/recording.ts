// A take while it is played in: what the microphone or a MIDI keyboard hears
// is kept as it comes, so a page that is closed meanwhile loses nothing.

import type { TimeSignature } from '@gakufu/core'
import {
  Click,
  turnOn,
  whenStill,
  type ClickSound,
  type Output,
} from '@gakufu/playback'
import {
  named,
  PEAKS_A_SECOND,
  steadyBeats,
  Thinner,
  ticksIn,
  type Counting,
} from '@gakufu/tools'
import { keepAwake } from '../../awake.ts'
import { newId } from '../../db.ts'
import { heardAt } from '../../heardAt.ts'
import { delayOf, hasMicrophone, openMicrophone } from '../../microphone.ts'
import { hasMidi, listenToMidi, type MidiKey } from '../../midiInput.ts'
import {
  IN_USE,
  INSTRUMENT_GONE,
  MICROPHONE_GONE,
  NO_INSTRUMENT,
  NO_MICROPHONE,
  NO_MIDI,
  PlayInRefused,
  SOUND_STOPPED,
} from '../../playInRefusal.ts'
import { keepSound, keepTake, type Played, type Take } from './takes.ts'

export const LONGEST_SECONDS = 5 * 60
const LONG_ENOUGH = 'Five minutes is the limit. That much is kept.'
export const NOT_KEPT = 'This device has no room for more.'

// Less than this is a press of Record and Stop, and no take.
const SHORTEST_SECONDS = 0.3
// A take starts this long before the first beat, for a note played early.
const LEAD_SECONDS = 0.5
// The silent count starts this long after it is asked for, as a click does.
const LIGHT_DELAY = 0.1

// What a take is played to: nothing, a click, or lights that make no sound.
export type PlayedTo = 'none' | 'click' | 'light'

export type RecordingChoices = {
  played: Played
  to: PlayedTo
  tempo: number
  // Beats in a measure.
  beats: number
  clickSound: ClickSound
}

// The beats it is played to, with the audio clock's time of the first after
// the count.
export type Led = { counting: Counting; downbeat: number }

export type Recording = {
  context: AudioContext
  led: Led | undefined
  // When its first moment was, by the audio clock, once there is one.
  start: () => number | undefined
  // How far the wave went in each hundredth of a second so far.
  peaks: number[]
  // Ends it, and settles with the take, or with nothing where nothing was
  // played.
  finish: () => Promise<Take | undefined>
}

const PRINTED: Record<number, TimeSignature> = {
  2: { beats: 2, beatType: 4 },
  3: { beats: 3, beatType: 4 },
}
const COMMON: TimeSignature = { beats: 4, beatType: 4 }

export function newTake(played: Played, rate: number, title = ''): Take {
  const isPiano = played === 'piano' || played === 'midi'
  return {
    id: newId(),
    made: Date.now(),
    played,
    rate,
    seconds: 0,
    isHeard: false,
    worked: {
      title,
      notes: [],
      time: COMMON,
      grid: 'eighth',
      instrument:
        played === 'guitar' ? 'guitar' : isPiano ? 'piano' : 'recorder',
    },
  }
}

// Counts in, and goes on, with a click or without a sound.
function lead(
  { context, master }: Output,
  { to, tempo, beats, clickSound }: RecordingChoices,
  signal: AbortSignal,
): Led | undefined {
  if (to === 'none') return undefined
  const count = (beats * 60) / tempo
  const counting = { tempo, beats, between: 1, from: -count, first: 0 } as const
  if (to === 'light') {
    return { counting, downbeat: context.currentTime + LIGHT_DELAY + count }
  }
  const downbeat = new Click().start(
    { context, master },
    (from, before) => ticksIn(counting, from, before),
    -count,
    signal,
    clickSound,
  )
  return { counting, downbeat }
}

// The take with the beats it was played to, which it starts before.
function withBeats(
  take: Take,
  led: Led | undefined,
  { tempo, beats }: RecordingChoices,
  start: number,
): Take {
  if (!led) return take
  const known = {
    beats: steadyBeats(led.downbeat - start, tempo),
    time: PRINTED[beats] ?? COMMON,
  }
  return { ...take, worked: { ...take.worked, ...known } }
}

async function fromMicrophone(
  choices: RecordingChoices,
  onEnd: (why: string) => void,
  signal: AbortSignal,
): Promise<Recording> {
  if (!hasMicrophone()) throw new PlayInRefused(NO_MICROPHONE)
  const { devices, output, hearWith } = await openMicrophone(
    () => onEnd(MICROPHONE_GONE),
    signal,
  )
  const { context } = output
  const led = lead(output, choices, signal)
  // How late the microphone hears what is played to the click, which itself is
  // heard a little after the audio clock has it.
  const late =
    choices.to === 'click' ? (delayOf(devices) ?? context.outputLatency) : 0
  let start: number | undefined
  let lots = 0
  let kept: Promise<void> = Promise.resolve()
  const peaks: number[] = []
  const thinner = new Thinner(context.sampleRate, (lot) => {
    take = { ...take, seconds: take.seconds + lot.length / thinner.rate }
    kept = Promise.all([kept, keepSound(take, lots, lot)]).then(() => undefined)
    kept.catch(() => onEnd(NOT_KEPT))
    lots += 1
    if (take.seconds >= LONGEST_SECONDS) onEnd(LONG_ENOUGH)
  })
  let take = newTake(choices.played, thinner.rate)
  hearWith((samples, heard) => {
    const time = heard - late
    if (led && time < led.downbeat - LEAD_SECONDS) return
    if (start === undefined) {
      start = time
      take = withBeats(take, led, choices, start)
    }
    const at = Math.floor((time - start) * PEAKS_A_SECOND)
    const peak = samples.reduce((most, one) => Math.max(most, Math.abs(one)), 0)
    while (peaks.length <= at) peaks.push(0)
    peaks[at] = Math.max(peaks[at] ?? 0, peak)
    thinner.hear(samples)
  })
  return {
    context,
    led,
    peaks,
    start: () => start,
    finish: async () => {
      thinner.end()
      await kept
      return take.seconds < SHORTEST_SECONDS ? undefined : take
    },
  }
}

async function fromKeys(
  choices: RecordingChoices,
  onEnd: (why: string) => void,
  signal: AbortSignal,
): Promise<Recording> {
  if (!hasMidi()) throw new PlayInRefused(NO_MIDI)
  type Struck = { midi: number; start: number; end: number | undefined }
  const struck: Struck[] = []
  let onKey = (_: MidiKey): void => undefined
  const { instruments, listening } = await listenToMidi(
    undefined,
    { key: (key) => onKey(key), gone: () => onEnd(INSTRUMENT_GONE) },
    signal,
  )
  if (listening === 0) {
    throw new PlayInRefused(instruments.length > 0 ? IN_USE : NO_INSTRUMENT)
  }
  const output = await turnOn()
  signal.throwIfAborted()
  const { context } = output
  const led = lead(output, choices, signal)
  const start = led ? led.downbeat - LEAD_SECONDS : context.currentTime
  const take = withBeats(newTake('midi', 0), led, choices, start)
  const played = (): Take => {
    const now = context.currentTime - start
    const notes = named(
      struck
        .map(({ end = now, ...note }) => ({ ...note, end }))
        .filter((note) => note.end > note.start && note.start >= 0),
    )
    const worked = { ...take.worked, notes }
    return { ...take, isHeard: true, seconds: now, worked }
  }
  let kept: Promise<void> = Promise.resolve()
  onKey = ({ midi, isDown, time }) => {
    const heard = heardAt(context, time) - start
    const held = struck.findLast(
      (note) => note.midi === midi && note.end === undefined,
    )
    if (held) held.end = heard
    if (isDown) {
      struck.push({ midi, start: heard, end: undefined })
      return
    }
    kept = Promise.all([kept, keepTake(played())]).then(() => undefined)
    kept.catch(() => onEnd(NOT_KEPT))
  }
  const tooLong = setTimeout(
    () => onEnd(LONG_ENOUGH),
    (start - context.currentTime + LONGEST_SECONDS) * 1000,
  )
  signal.addEventListener('abort', () => clearTimeout(tooLong))
  return {
    context,
    led,
    peaks: [],
    start: () => start,
    finish: async () => {
      const whole = played()
      if (whole.worked.notes.length === 0) return undefined
      await kept
      await keepTake(whole)
      return whole
    },
  }
}

// Starts a take, which goes on until the signal is aborted. `onEnd` is called
// where it has to stop by itself, with why. This has to come from a press, or
// the browser keeps the sound off.
export async function startRecording(
  choices: RecordingChoices,
  onEnd: (why: string) => void,
  signal: AbortSignal,
): Promise<Recording> {
  const output = await turnOn()
  signal.throwIfAborted()
  const start = choices.played === 'midi' ? fromKeys : fromMicrophone
  const recording = await start(choices, onEnd, signal)
  whenStill(output, () => onEnd(SOUND_STOPPED), signal)
  signal.addEventListener('abort', keepAwake())
  return recording
}
