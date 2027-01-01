// A take while it is played in: what the microphone or a MIDI keyboard hears
// is kept as it comes, so a page that is closed meanwhile loses nothing.

import { expectSound, turnOn, whenStill, type Output } from '@gakufu/playback'
import {
  named,
  nearestNote,
  Needle,
  PEAKS_A_SECOND,
  PitchReader,
  steadyBeats,
  Thinner,
} from '@gakufu/tools'
import { keepAwake } from '../../awake.ts'
import { newId } from '../../db.ts'
import { heardAt } from '../../heardAt.ts'
import { hearKeys, type KeyListener } from '../../hearKeys.ts'
import {
  hasMicrophone,
  openMicrophone,
  type Microphone,
} from '../../microphone.ts'
import type { MidiKey } from '../../midiInput.ts'
import {
  IN_ANOTHER_TAB,
  MICROPHONE_GONE,
  NO_MICROPHONE,
  PlayInRefused,
  reasonFor,
  SOUND_STOPPED,
} from '../../playInRefusal.ts'
import { holdTake } from './heldTake.ts'
import {
  forgetTake,
  isOneLine,
  keepSound,
  keepTake,
  type Played,
  type Take,
  type Worked,
} from './takes.ts'

export const LONGEST_SECONDS = 5 * 60
export const NOTHING_PLAYED = 'Nothing was recorded.'
const LONG_ENOUGH = 'Five minutes is the limit. That much is kept.'
const NOT_KEPT = 'This device has no room for more.'

// Less than this is a press of Record and Stop, and no take.
const SHORTEST_SECONDS = 0.3
// A take starts this long before the first beat, for a note played early.
const LEAD_SECONDS = 0.5
// A take's notes are named by this A, in hertz, as what hears them later does.
const CONCERT_A = 440

// The beats a take is played to.
export type Lead = {
  // Starts them, with a count before them, until the signal is aborted, and
  // gives the audio clock's time of the first after the count.
  start: (output: Output, signal: AbortSignal) => number
  // In beats a minute.
  tempo: number
  // How long after that beat the first whole measure starts, in seconds, where
  // it doesn't start there.
  pickup?: number
  // How late a microphone hears them, in seconds, which is found before they
  // start. Beats that make no sound have none.
  delay?: (microphone: Microphone, signal: AbortSignal) => Promise<number>
}

export type ToRecord = {
  // What it goes into, with nothing played in it yet.
  take: Take
  // Nothing for one that is played freely.
  lead: Lead | undefined
  // The id of the MIDI instrument that is heard, or none for every one.
  instrument?: string | undefined
}

export type RecordingListener = Omit<KeyListener, 'key' | 'gone'> & {
  // It has to stop by itself, with why.
  end: (why: string) => void
  // Told the note that sounds, as a MIDI note, or nothing in a silence. It is
  // shown and not kept: a recording's notes are heard once it is whole. Of a
  // guitar and a piano nothing is told, since of a chord only one pitch is
  // heard meanwhile, and mostly one that nobody played.
  sounds?: (midi: number | undefined) => void
}

export type Recording = {
  output: Output
  // The audio clock's time of the first beat it is played to.
  downbeat: number | undefined
  // When its first moment was, by the audio clock, once there is one.
  start: () => number | undefined
  // How far the wave went in each hundredth of a second so far.
  peaks: number[]
  // Ends it, and settles with the take, or with nothing where nothing was
  // played.
  finish: () => Promise<Take | undefined>
}

// Does what keeps some of a take, for as long as it is this tab's.
type Keep = (write: () => Promise<void>) => Promise<void>

// Why something was not recorded, in words. What storage refuses has no more to
// say than that there is no room.
export function whyNotRecorded(error: unknown): string {
  const isFull = error instanceof DOMException && error.name.includes('Quota')
  return isFull ? NOT_KEPT : reasonFor(error)
}

// A take with nothing in it yet but what is known of its music.
export function newTake(
  played: Played,
  known: Partial<Worked> = {},
  rate = 0,
): Take {
  const isPiano = played === 'piano' || played === 'midi'
  return {
    id: newId(),
    made: Date.now(),
    played,
    rate,
    seconds: 0,
    isHeard: false,
    worked: {
      title: '',
      notes: [],
      time: { beats: 4, beatType: 4 },
      grid: 'eighth',
      instrument:
        played === 'guitar' ? 'guitar' : isPiano ? 'piano' : 'recorder',
      ...known,
    },
  }
}

// The take with the beats it was played to, the first of which was so many
// seconds into it.
function withBeats(take: Take, first: number, lead: Lead): Take {
  const beats = steadyBeats(first + (lead.pickup ?? 0), lead.tempo)
  return { ...take, worked: { ...take.worked, beats } }
}

// Names the note that sounds, held still as a tuner's is, so that one stray
// pitch names none.
function noteReader(
  { context }: Output,
  onNote: (midi: number | undefined) => void,
): PitchReader {
  const needle = new Needle()
  return new PitchReader(context.sampleRate, (pitch) => {
    const shown = needle.show(pitch, context.currentTime)
    onNote(shown?.isSounding ? nearestNote(shown.hertz, CONCERT_A) : undefined)
  })
}

async function fromMicrophone(
  { take: empty, lead }: ToRecord,
  on: RecordingListener,
  keep: Keep,
  signal: AbortSignal,
): Promise<Recording> {
  if (!hasMicrophone()) throw new PlayInRefused(NO_MICROPHONE)
  await turnOn()
  signal.throwIfAborted()
  const microphone = await openMicrophone(() => on.end(MICROPHONE_GONE), signal)
  const { output } = microphone
  const { context } = output
  const late = (await lead?.delay?.(microphone, signal)) ?? 0
  signal.throwIfAborted()
  const downbeat = lead?.start(output, signal)
  let start: number | undefined
  let lots = 0
  let kept: Promise<void> = Promise.resolve()
  const peaks: number[] = []
  const thinner = new Thinner(context.sampleRate, (lot) => {
    const longer = {
      ...take,
      seconds: take.seconds + lot.length / thinner.rate,
    }
    const number = lots
    const isKept = keep(() => keepSound(longer, number, lot))
    kept = Promise.all([kept, isKept]).then(() => undefined)
    kept.catch(() => on.end(NOT_KEPT))
    take = longer
    lots += 1
    if (take.seconds >= LONGEST_SECONDS) on.end(LONG_ENOUGH)
  })
  let take = { ...empty, rate: thinner.rate }
  const reader =
    on.sounds && isOneLine(empty.played)
      ? noteReader(output, on.sounds)
      : undefined
  microphone.hearWith((samples, heard) => {
    const time = heard - late
    if (downbeat !== undefined && time < downbeat - LEAD_SECONDS) return
    if (start === undefined) {
      start = time
      if (lead && downbeat !== undefined) {
        take = withBeats(take, downbeat - start, lead)
      }
    }
    const at = Math.floor((time - start) * PEAKS_A_SECOND)
    const peak = samples.reduce((most, one) => Math.max(most, Math.abs(one)), 0)
    while (peaks.length <= at) peaks.push(0)
    peaks[at] = Math.max(peaks[at] ?? 0, peak)
    thinner.hear(samples)
    reader?.hear(samples)
  })
  return {
    output,
    downbeat,
    peaks,
    start: () => start,
    finish: async () => {
      thinner.end()
      await kept
      if (take.seconds >= SHORTEST_SECONDS) return take
      await forgetTake(take.id)
      return undefined
    },
  }
}

async function fromKeys(
  { take: empty, lead, instrument }: ToRecord,
  on: RecordingListener,
  keep: Keep,
  signal: AbortSignal,
): Promise<Recording> {
  type Struck = { midi: number; start: number; end: number | undefined }
  const struck: Struck[] = []
  let onKey = (_: MidiKey): void => undefined
  // The browser may ask about the instrument, and by then the press is over
  // that lets sound be turned on. Why it can't be is said once it is wanted.
  expectSound()
  await hearKeys(
    instrument,
    { ...on, key: (key) => onKey(key), gone: on.end },
    signal,
  )
  const output = await turnOn()
  signal.throwIfAborted()
  const { context } = output
  const downbeat = lead?.start(output, signal)
  const start =
    downbeat === undefined ? context.currentTime : downbeat - LEAD_SECONDS
  const take = lead ? withBeats(empty, LEAD_SECONDS, lead) : empty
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
      on.sounds?.(midi)
      return
    }
    on.sounds?.(struck.findLast(({ end }) => end === undefined)?.midi)
    const now = played()
    const isKept = keep(() => keepTake(now))
    kept = Promise.all([kept, isKept]).then(() => undefined)
    kept.catch(() => on.end(NOT_KEPT))
  }
  const tooLong = setTimeout(
    () => on.end(LONG_ENOUGH),
    (start - context.currentTime + LONGEST_SECONDS) * 1000,
  )
  signal.addEventListener('abort', () => clearTimeout(tooLong))
  return {
    output,
    downbeat,
    peaks: [],
    start: () => start,
    finish: async () => {
      const whole = played()
      if (whole.worked.notes.length === 0) return undefined
      await kept
      await keep(() => keepTake(whole))
      return whole
    },
  }
}

// Starts a take, which goes on until the signal is aborted, and is this tab's
// until all of it is kept. This has to come from a press, or the browser keeps
// the sound off.
export async function startRecording(
  toRecord: ToRecord,
  on: RecordingListener,
  signal: AbortSignal,
): Promise<Recording> {
  const start = toRecord.take.played === 'midi' ? fromKeys : fromMicrophone
  const holding = holdTake(toRecord.take.id)
  const letGo = () => holding.then((held) => held?.letGo())
  const keep: Keep = async (write) => {
    const held = await holding
    if (!held?.lost.aborted) await write()
  }
  try {
    const recording = await start(toRecord, on, keep, signal)
    const held = await holding
    signal.throwIfAborted()
    held?.lost.addEventListener('abort', () => on.end(IN_ANOTHER_TAB))
    whenStill(recording.output, () => on.end(SOUND_STOPPED), signal)
    signal.addEventListener('abort', keepAwake())
    let finished: Promise<Take | undefined> | undefined
    const finish = () => (finished ??= recording.finish().finally(letGo))
    // Whoever ended it may be gone by then, and its last second is kept still.
    signal.addEventListener('abort', () => void finish().catch(() => undefined))
    return { ...recording, finish }
  } catch (error) {
    void letGo()
    throw error
  }
}
