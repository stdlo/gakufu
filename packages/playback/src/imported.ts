// Bringing what notes in a soundfont's sounds are played from: only the
// recordings those notes need are read from the file, since one piano can have
// some hundreds of megabytes of them.

import { DEFAULT_VELOCITY, MIDDLE_C, type ImportedSound } from '@gakufu/core'
import {
  layersOfSound,
  readCompressed,
  readFrames,
  SoundfontError,
  type Layer,
  type SampleRecord,
  type Soundfont,
} from '@gakufu/soundfont'
import {
  gainOf,
  loaded,
  nameOf,
  nearest,
  struckBy,
  type PlayedLayer,
  type Recording,
  type Struck,
} from './layers.ts'
import { Pace } from './pace.ts'
import { fadeEnd, HELD_LEVEL, LONGEST_SECONDS, loudness } from './shape.ts'

// The most that recordings may take while the page is open, in bytes. Reading
// a page of a PDF takes ten times as much, and a grand piano recorded at five
// strengths fits whole.
const MOST_BYTES = 200_000_000
const FRAME_BYTES = Float32Array.BYTES_PER_ELEMENT

// The sound cards that soundfonts were made for softened a sound by this share
// of what its file says, and so do the players since, FluidSynth and MuseScore
// among them, since most files were made by ear to that.
const ATTENUATION_SHARE = 0.4

// The most recordings that one note may sound. A full orchestra in one sound has
// five.
const MOST_AT_ONCE = 32

// How loud a sound is, is told from this much of a note.
const LEVEL_SECONDS = 0.5
// A recording that is all but silent is made no more than this much louder.
const MOST_LOUDER = 8

const TOO_LARGE = 'This sound needs over 200 MB here. Choose a smaller one.'
const TOO_FULL = 'This sound plays too much at once. Choose another.'
const NOT_DECODED = 'This browser can’t decode that .sf3. Try its .sf2.'

// The rates every browser has a buffer at.
const LEAST_RATE = 8000
const MOST_RATE = 96000

// The frames of its recording that a layer plays: up to the end of the part
// that goes round, or for one that is played once no more than is played of
// the app's own recordings.
function framesOf({ samples: [sample], to, round }: Layer): number {
  if (!sample) return 0
  if (!round) return Math.min(to, LONGEST_SECONDS * sample.rate)
  // How long a compressed recording is, is not known before it is decoded.
  return sample.isCompressed
    ? round.to
    : Math.min(round.to, sample.to - sample.from)
}

// Each layer with what it is played from, which layers that go round the same
// part of the same samples have together.
function withRecordings(layers: Layer[]): (Layer & { recording: Recording })[] {
  const recordings = new Map<string, Recording>()
  return layers.map((layer) => {
    const { samples, round } = layer
    const name = JSON.stringify([samples.map(({ from }) => from), round])
    const recording = recordings.get(name) ?? { samples, round, frames: 0 }
    recordings.set(name, recording)
    recording.frames = Math.max(recording.frames, framesOf(layer))
    return { ...layer, recording }
  })
}

async function decoded(
  font: Soundfont,
  sample: SampleRecord,
): Promise<Float32Array> {
  const { bytes, rate } = await readCompressed(font, sample)
  try {
    // At its own rate, so that the frames a loop is counted in are the same.
    const context = new OfflineAudioContext(1, 1, rate)
    return (await context.decodeAudioData(bytes)).getChannelData(0)
  } catch (error) {
    throw new SoundfontError(NOT_DECODED, { cause: error })
  }
}

// The first frames of a recording, as many as are asked for. A browser can
// leave out the last few of a compressed one: where it goes round they are as
// they were one round before.
function lasting(
  samples: Float32Array,
  length: number,
  round: Recording['round'],
): Float32Array {
  const frames = new Float32Array(length)
  frames.set(samples.subarray(0, length))
  if (!round) return frames
  for (let frame = samples.length; frame < length; frame += 1) {
    frames[frame] = frames[frame - (round.to - round.from)] ?? 0
  }
  return frames
}

// Reads a recording, its samples added up where it has several. They are read
// one after another, since each takes memory of its own until it is added.
async function bufferOf(
  font: Soundfont,
  { samples, frames, round }: Recording,
): Promise<AudioBuffer> {
  const sum = new Float32Array(frames)
  let whole = 0
  for (const sample of samples) {
    const read = sample.isCompressed
      ? await decoded(font, sample)
      : await readFrames(font, sample, frames)
    whole = Math.max(whole, read.length)
    const heard = lasting(read, frames, round)
    for (let frame = 0; frame < frames; frame += 1) {
      sum[frame] = (sum[frame] ?? 0) + (heard[frame] ?? 0)
    }
  }
  const length = Math.max(1, round ? frames : Math.min(whole, frames))
  const buffer = new AudioBuffer({
    length,
    sampleRate: Math.min(
      MOST_RATE,
      Math.max(LEAST_RATE, samples[0]?.rate ?? LEAST_RATE),
    ),
  })
  buffer.copyToChannel(sum.subarray(0, length), 0)
  if (length < whole && !round) {
    fadeEnd(buffer.getChannelData(0), buffer.sampleRate)
  }
  return buffer
}

// Lets go of recordings that are not needed now, those of the sound asked for
// longest ago first, until the ones that are have room.
function makeRoom(needed: Set<Recording>): void {
  const others = [...loaded.values()]
    .flat()
    .map(({ recording }) => recording)
    .filter((recording) => recording.buffer && !needed.has(recording))
  const recordings = new Set([...others, ...needed])
  let bytes = 0
  for (const { buffer, frames } of recordings) {
    bytes += (buffer?.length ?? frames) * FRAME_BYTES
  }
  for (const other of others) {
    if (bytes <= MOST_BYTES) return
    bytes -= (other.buffer?.length ?? 0) * FRAME_BYTES
    delete other.buffer
  }
  if (bytes > MOST_BYTES) throw new SoundfontError(TOO_LARGE)
}

// Reads a recording, unless it has been read.
async function readOne(
  font: Soundfont,
  recording: Recording,
  pace: Pace,
): Promise<void> {
  if (recording.buffer) return
  await pace.step()
  recording.buffer = await bufferOf(font, recording)
}

// The recordings that a note sounds.
function recordingsFor(layers: PlayedLayer[], note: Struck): Recording[] {
  const recordings = struckBy(layers, note).map(({ recording }) => recording)
  const count = recordings.reduce((sum, { samples }) => sum + samples.length, 0)
  if (count > MOST_AT_ONCE) throw new SoundfontError(TOO_FULL)
  return recordings
}

// How much louder than its file has it a sound is played, so that a note of it
// is about as loud as one of the app's own: files differ by more than ten
// decibels. It is told from one note, the nearest to middle C, so that between
// its notes the sound is as loud and as soft as whoever made it had it.
async function levelOf(
  font: Soundfont,
  layers: PlayedLayer[],
  pace: Pace,
): Promise<number> {
  const [first] = layers.toSorted(
    (a, b) =>
      Math.abs(nearest(MIDDLE_C, a.keys) - MIDDLE_C) -
      Math.abs(nearest(MIDDLE_C, b.keys) - MIDDLE_C),
  )
  if (!first) return 1
  const note = {
    midi: nearest(MIDDLE_C, first.keys),
    velocity: nearest(DEFAULT_VELOCITY, first.velocities),
  }
  const recordings = new Set(recordingsFor(layers, note))
  makeRoom(recordings)
  for (const recording of recordings) await readOne(font, recording, pace)
  const powers = struckBy(layers, note).map(({ recording, from, gain }) => {
    const { buffer } = recording
    if (!buffer) return 0
    const heard = from + Math.round(LEVEL_SECONDS * buffer.sampleRate)
    const end = Math.min(buffer.length, heard)
    if (from >= end) return 0
    return (loudness(buffer.getChannelData(0), from, end) * gain) ** 2
  })
  const level = Math.sqrt(powers.reduce((sum, power) => sum + power, 0))
  return level > 0 ? Math.min(MOST_LOUDER, HELD_LEVEL / level) : 1
}

// A sound's layers, each as loud as it is to be played.
async function layersToPlay(
  font: Soundfont,
  sound: ImportedSound,
  pace: Pace,
): Promise<PlayedLayer[]> {
  const layers = withRecordings(layersOfSound(font, sound) ?? []).map(
    (layer) => ({
      ...layer,
      gain: gainOf(layer.attenuation * ATTENUATION_SHARE),
    }),
  )
  const level = await levelOf(font, layers, pace)
  return layers.map((layer) => ({ ...layer, gain: layer.gain * level }))
}

export { nameOf } from './layers.ts'
export { Pace } from './pace.ts'

// A sound, the soundfont it is of, and the notes that will be played in it.
export type Wanted = { sound: ImportedSound; font: Soundfont; notes: Struck[] }

async function readFor(wanted: Wanted[], pace: Pace): Promise<void> {
  const needed: {
    name: string
    font: Soundfont
    recordings: Set<Recording>
  }[] = []
  for (const { sound, font, notes } of wanted) {
    const name = nameOf(sound)
    const layers = loaded.get(name) ?? (await layersToPlay(font, sound, pace))
    loaded.delete(name)
    loaded.set(name, layers)
    const recordings = notes.flatMap((note) => recordingsFor(layers, note))
    needed.push({ name, font, recordings: new Set(recordings) })
  }
  makeRoom(new Set(needed.flatMap(({ recordings }) => [...recordings])))
  for (const { name, font, recordings } of needed) {
    for (const recording of recordings) {
      // A sound that was let go of meanwhile is wanted by nobody.
      if (loaded.has(name)) await readOne(font, recording, pace)
    }
  }
}

// The readings that are not over.
const readings = new Set<Promise<void>>()

// Reads what these notes are played from, but for what has been read before,
// after what was asked for earlier, so that no recording is read twice. It is
// read at the pace given, and otherwise at once. Rejects with a
// `SoundfontError` when some can't be read.
export async function bringLayers(
  wanted: Wanted[],
  pace = new Pace(false),
): Promise<void> {
  const earlier = Promise.allSettled(readings)
  const reading = earlier.then(() => readFor(wanted, pace))
  readings.add(reading)
  try {
    await reading
  } finally {
    readings.delete(reading)
  }
}

// Lets go of every sound of a soundfont that was removed.
export function forgetFont(id: string): void {
  for (const name of [...loaded.keys()]) {
    if (name.startsWith(`${id}/`)) loaded.delete(name)
  }
}
