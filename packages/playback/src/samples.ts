// The recordings a sampled sound is played from, fetched and made ready
// the first time the sound is wanted, and kept for as long as the page is
// open.

import { sampleFilesOf } from './sampleFiles.ts'
import { held, struck } from './shape.ts'
import type { SampledSound } from './sounds.ts'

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
const coming = new Map<SampledSound, Promise<void>>()

// A sound's recordings, once they have been fetched.
export function samplesOf(sound: SampledSound): Sample[] | undefined {
  return ready.get(sound)
}

// The sounds whose recordings are here or on their way, in words.
export function recordingsHeld(): string[] {
  const onTheirWay = [...coming.keys()].filter((sound) => !ready.has(sound))
  return [...ready.keys(), ...onTheirWay.map((sound) => `${sound} coming`)]
}

// The channels of a recording mixed into one, which is what a phone's
// speaker plays in any case, and takes half the memory.
function mixed(decoded: AudioBuffer): Float32Array {
  const samples = new Float32Array(decoded.length)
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

async function fetchSample(
  context: BaseAudioContext,
  sound: SampledSound,
  file: { midi: number; address: string },
): Promise<Sample> {
  const response = await fetch(file.address)
  if (!response.ok) {
    throw new Error(`${file.address} was not fetched: ${response.status}`)
  }
  const decoded = await context.decodeAudioData(await response.arrayBuffer())
  const recorded = mixed(decoded)
  const rate = decoded.sampleRate
  if (!HELD.has(sound)) {
    return { midi: file.midi, buffer: bufferOf(struck(recorded, rate), rate) }
  }
  const { samples, roundFrom } = held(recorded, rate)
  return {
    midi: file.midi,
    buffer: bufferOf(samples, rate),
    roundFrom: roundFrom / rate,
  }
}

// Fetches a sound's recordings, unless they are here or on their way.
// Rejects when one can't be fetched or read; the next call tries again.
export function fetchSamples(
  sound: SampledSound,
  context: BaseAudioContext,
): Promise<void> {
  const underWay = coming.get(sound)
  if (underWay) return underWay
  const fetching = Promise.all(
    sampleFilesOf(sound).files.map((file) => fetchSample(context, sound, file)),
  ).then(
    (samples) => {
      ready.set(sound, samples)
    },
    (error: unknown) => {
      coming.delete(sound)
      throw error
    },
  )
  coming.set(sound, fetching)
  return fetching
}
