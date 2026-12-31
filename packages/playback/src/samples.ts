// The recordings a sampled sound is played from, fetched and made ready
// when the sound is wanted, and kept until it no longer is.

import type { Sound } from '@gakufu/core'
import { sampleFilesOf } from './sampleFiles.ts'
import { Pace } from './pace.ts'
import { held, LONGEST_SECONDS, struck } from './shape.ts'
import { noteSound } from './soundLog.ts'
import { isSampled, type SampledSound } from './sounds.ts'

// One note of an instrument, recorded.
export type Sample = {
  midi: number
  buffer: AudioBuffer
  // For a held note: the seconds into the recording from which it goes
  // round, from its end, for as long as the note is held.
  roundFrom?: number
}

// The sounds whose notes are blown and held. The others are struck or
// plucked, and die away.
const HELD: ReadonlySet<SampledSound> = new Set(['baroque-recorder', 'flute'])

const ready = new Map<SampledSound, Sample[]>()
// Those under way, each with what calls it off, how fast it is made ready, and
// how many bytes of it have come.
type Coming = {
  fetched: Promise<void>
  calledOff: AbortController
  pace: Pace
  bytes: number
}
const coming = new Map<SampledSound, Coming>()

// A sound's recordings, once they have been fetched.
export function samplesOf(sound: SampledSound): Sample[] | undefined {
  return ready.get(sound)
}

// The sounds whose recordings are here or on their way, in words.
export function recordingsHeld(): string[] {
  return [...ready.keys(), ...[...coming.keys()].map((s) => `${s} coming`)]
}

// The seconds that are needed of a struck note's recording: what it is kept for,
// and more silence before it than any recording here has. A piano's string rings
// for three times as long, and mixing all of it would hold a phone up.
const STRUCK_SECONDS = LONGEST_SECONDS + 2

// The channels of a recording mixed into one, which is what a phone's
// speaker plays in any case, and takes half the memory.
function mixed(decoded: AudioBuffer, seconds = Infinity): Float32Array {
  const needed = Math.round(seconds * decoded.sampleRate)
  const samples = new Float32Array(Math.min(decoded.length, needed))
  for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
    const data = decoded.getChannelData(channel)
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] =
        (samples[index] ?? 0) + (data[index] ?? 0) / decoded.numberOfChannels
    }
  }
  return samples
}

function bufferOf(samples: Float32Array, sampleRate: number): AudioBuffer {
  const buffer = new AudioBuffer({ length: samples.length, sampleRate })
  buffer.getChannelData(0).set(samples)
  return buffer
}

// Fetches a file, telling of the bytes of each piece of it that comes.
async function bytesOf(
  address: string,
  signal: AbortSignal,
  movedOn: (bytes: number) => void,
): Promise<ArrayBuffer> {
  const response = await fetch(address, { signal })
  if (!response.ok || !response.body) {
    throw new Error(`${address} was not fetched: ${response.status}`)
  }
  const pieces = response.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(piece, whole) {
        movedOn(piece.length)
        whole.enqueue(piece)
      },
    }),
  )
  return new Response(pieces).arrayBuffer()
}

// How many of a sound's files are fetched at once. The browser keeps each
// once it is whole, so on a slow connection that is cut off, a few at a
// time leave whole files for the next try, and all at once only parts.
const FILES_AT_ONCE = 4

async function fetchFiles(
  sound: SampledSound,
  signal: AbortSignal,
  movedOn: (bytes: number) => void,
): Promise<{ midi: number; bytes: ArrayBuffer }[]> {
  const fetched: { midi: number; bytes: ArrayBuffer }[] = []
  const waiting = sampleFilesOf(sound).files.values()
  const fetchInTurn = async () => {
    for (const { midi, address } of waiting) {
      fetched.push({ midi, bytes: await bytesOf(address, signal, movedOn) })
    }
  }
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, fetchInTurn))
  return fetched
}

function sampleOf(
  sound: SampledSound,
  midi: number,
  decoded: AudioBuffer,
): Sample {
  const rate = decoded.sampleRate
  if (!HELD.has(sound)) {
    const recorded = mixed(decoded, STRUCK_SECONDS)
    return { midi, buffer: bufferOf(struck(recorded, rate), rate) }
  }
  const { samples, roundFrom } = held(mixed(decoded), rate)
  return {
    midi,
    buffer: bufferOf(samples, rate),
    roundFrom: roundFrom / rate,
  }
}

// Settles as the work does, or rejects as soon as the signal is aborted,
// for work that can't itself be stopped.
function unlessAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const { promise: aborted, reject } = Promise.withResolvers<never>()
  signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  if (signal.aborted) reject(signal.reason)
  return Promise.race([work, aborted])
}

// How many recordings are decoded at once for what is waited for. Each takes
// many times its room until it is cut to what is played, and a phone may not
// have that for all of them. Ahead of that it is one after another.
const DECODED_AT_ONCE = 3

async function samplesFrom(
  sound: SampledSound,
  sampleRate: number,
  signal: AbortSignal,
  movedOn: (bytes: number) => void,
  pace: Pace,
): Promise<Sample[]> {
  const packed = await fetchFiles(sound, signal, movedOn)
  const samples: Sample[] = []
  const waiting = packed.values()
  const decodeInTurn = async () => {
    // It needs no sound output, so one that is dead or not yet allowed holds
    // up no decoding. Safari decodes on a thread for each.
    const decoder = new OfflineAudioContext(1, 1, sampleRate)
    for (const { midi, bytes } of waiting) {
      await pace.step()
      const decoding = decoder.decodeAudioData(bytes)
      const decoded = await unlessAborted(decoding, signal)
      movedOn(0)
      samples.push(sampleOf(sound, midi, decoded))
    }
  }
  const others = Array.from({ length: DECODED_AT_ONCE - 1 }, () =>
    pace.hurried.then(decodeInTurn),
  )
  // With none left to decode, the others have nothing to wait for.
  const all = decodeInTurn().finally(() => pace.hurry())
  await Promise.all([all, ...others])
  return samples.toSorted((one, other) => one.midi - other.midi)
}

// How long the bringing of a sound may stand still, with no piece of any of
// its files coming, or with one recording being decoded. However slowly
// they come, recordings that are coming are waited for.
const LONGEST_STILL_MILLISECONDS = 40_000

async function fetchAll(
  sound: SampledSound,
  sampleRate: number,
  calledOff: AbortController,
  pace: Pace,
): Promise<void> {
  let standingStill: ReturnType<typeof setTimeout> | undefined
  const movedOn = (bytes: number) => {
    const underWay = coming.get(sound)
    if (underWay?.calledOff === calledOff) underWay.bytes += bytes
    clearTimeout(standingStill)
    standingStill = setTimeout(
      () => calledOff.abort(new Error('it stood still too long')),
      LONGEST_STILL_MILLISECONDS,
    )
  }
  movedOn(0)
  try {
    const samples = await samplesFrom(
      sound,
      sampleRate,
      calledOff.signal,
      movedOn,
      pace,
    )
    ready.set(sound, samples)
    noteSound(`${sound} loaded`)
  } catch (error) {
    noteSound(`${sound} not loaded: ${String(error)}`)
    // The files still coming are of no use without the one that failed.
    calledOff.abort(error)
    throw error
  } finally {
    clearTimeout(standingStill)
    if (coming.get(sound)?.calledOff === calledOff) coming.delete(sound)
  }
}

// Fetches a sound's recordings and decodes them at a sample rate, unless
// they are here or on their way. Ahead of when it is wanted, that is done while
// the page is idle, until it is asked for again without `isAhead`. Rejects when
// one can't be fetched or read, or nothing more of them comes; the next call
// tries again.
export function fetchSamples(
  sound: SampledSound,
  sampleRate: number,
  isAhead = false,
): Promise<void> {
  if (ready.has(sound)) return Promise.resolve()
  const underWay = coming.get(sound)
  if (underWay) {
    if (!isAhead) underWay.pace.hurry()
    return underWay.fetched
  }
  const calledOff = new AbortController()
  const pace = new Pace(isAhead)
  const fetched = fetchAll(sound, sampleRate, calledOff, pace)
  coming.set(sound, { fetched, calledOff, pace, bytes: 0 })
  return fetched
}

// How many bytes of a sound's recordings have come, of those on their way.
export function bytesCome(sound: SampledSound): number {
  return coming.get(sound)?.bytes ?? 0
}

// Lets go of the recordings of every sound but these, and calls off those
// on their way: decoded, the piano's thirty notes of up to eight seconds
// take 41 MB.
export function keepSamples(sounds: ReadonlySet<Sound>): void {
  for (const sound of ready.keys()) {
    if (!sounds.has(sound)) ready.delete(sound)
  }
  for (const [sound, { calledOff }] of coming) {
    if (sounds.has(sound)) continue
    coming.delete(sound)
    calledOff.abort(new Error('another sound was chosen'))
  }
}

// Whether these sounds can be played as they are, with nothing to fetch
// first.
export function areFetched(sounds: Iterable<Sound>): boolean {
  return [...sounds].every((sound) => !isSampled(sound) || ready.has(sound))
}
