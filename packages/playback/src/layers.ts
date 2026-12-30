// Notes played in a sound of a soundfont: what each needs is found among the
// sound's layers, and every layer it is in sounds for it. The reader of
// soundfonts, which brings the recordings, is no part of what the app loads
// when it opens, so nothing of it but its types is used here.

import {
  DEFAULT_VELOCITY,
  MIDDLE_C,
  type ImportedSound,
  type PerformedNote,
} from '@gakufu/core'
import type { Envelope, Layer, Range, SampleRecord } from '@gakufu/soundfont'
import { gainNode, ringing, type Tone, type Voice } from './voice.ts'

// What a layer is played from, which other layers of the sound may be too.
export type Recording = {
  samples: SampleRecord[]
  // The most that any layer plays of it.
  frames: number
  // The part of it that is gone round while a note is held.
  round?: Layer['round']
  // Once a note has asked for it and it has been read.
  buffer?: AudioBuffer
}

export type PlayedLayer = Layer & { recording: Recording; gain: number }

// The sounds that have been asked for, the last one last.
export const loaded = new Map<string, PlayedLayer[]>()

export function nameOf({ font, bank, program }: ImportedSound): string {
  return `${font}/${bank}/${program}`
}

// Lets go of every sound but these, with its recordings.
export function keepLayers(sounds: Iterable<ImportedSound>): void {
  const names = new Set([...sounds].map(nameOf))
  for (const name of [...loaded.keys()]) {
    if (!names.has(name)) loaded.delete(name)
  }
}

// What tells one note's sound from another's.
export type Struck = Pick<PerformedNote, 'midi' | 'velocity'>

function isIn({ from, to }: Range, value: number): boolean {
  return value >= from && value <= to
}

// The number of a range that is nearest to one wanted.
export function nearest(wanted: number, { from, to }: Range): number {
  return Math.min(to, Math.max(from, wanted))
}

// The layers that sound for a note. One outside the sound's keys is played at
// its own pitch by those of the nearest key.
export function struckBy(layers: PlayedLayer[], note: Struck): PlayedLayer[] {
  // Inside a hairpin a note may be struck between two whole numbers.
  const velocity = Math.round(note.velocity ?? DEFAULT_VELOCITY)
  const asHard = layers.filter(({ velocities }) => isIn(velocities, velocity))
  const own = asHard.filter(({ keys }) => isIn(keys, note.midi))
  if (own.length > 0) return own
  const [key = note.midi] = asHard
    .map(({ keys }) => nearest(note.midi, keys))
    .toSorted((a, b) => Math.abs(a - note.midi) - Math.abs(b - note.midi))
  return asHard.filter(({ keys }) => isIn(keys, key))
}

// The layers that sound for a note, or nothing when the sound's recordings
// for it have not been read.
export function layersFor(
  sound: ImportedSound,
  note: Struck,
): PlayedLayer[] | undefined {
  const all = loaded.get(nameOf(sound))
  const layers = all && struckBy(all, note)
  return layers?.every(({ recording }) => recording.buffer) ? layers : undefined
}

// Ten octaves, all that can be heard, is as far from its own pitch as a
// recording is played. A file's numbers can add up to a speed that no browser
// takes.
const FARTHEST_CENTS: Range = { from: -12000, to: 12000 }

// A hundred decibels down is silence.
const SILENT = 100

export function gainOf(decibels: number): number {
  return 10 ** (-decibels / 20)
}

// The loudness of a note from its start, as its envelope has it: a rise in a
// straight line, and a fall by as many decibels in every moment.
function shaped(
  context: BaseAudioContext,
  layer: PlayedLayer,
  midi: number,
  start: number,
): GainNode {
  const { delay, attack, hold, decay, sustain }: Envelope = layer.envelope
  const below = MIDDLE_C - midi
  const output = gainNode(context, 0)
  const { gain } = output
  gain.setValueAtTime(0, start + delay)
  gain.linearRampToValueAtTime(layer.gain, start + delay + attack)
  if (sustain === 0) return output
  const fall = Math.min(sustain, SILENT)
  const full = start + delay + attack + hold * 2 ** (below * layer.holdAKey)
  gain.setValueAtTime(layer.gain, full)
  gain.exponentialRampToValueAtTime(
    layer.gain * gainOf(fall),
    full + decay * 2 ** (below * layer.decayAKey) * (fall / SILENT),
  )
  return output
}

function layerTone(
  context: BaseAudioContext,
  layer: PlayedLayer,
  midi: number,
  start: number,
): Tone | undefined {
  const { samples, buffer } = layer.recording
  const rate = samples[0]?.rate
  if (!buffer || rate === undefined) return undefined
  const seconds = (frames: number) =>
    Math.min(frames, buffer.length) / buffer.sampleRate
  const { round } = layer
  const goesRound = round !== undefined && round.from < buffer.length
  const cents = nearest(
    layer.cents + (midi - MIDDLE_C) * layer.centsAKey,
    FARTHEST_CENTS,
  )
  const source = new AudioBufferSourceNode(context, {
    buffer,
    // A buffer has a rate that a browser can have, which the recording's own
    // may be outside.
    playbackRate: (2 ** (cents / 1200) * rate) / buffer.sampleRate,
    ...(goesRound && {
      loop: true,
      loopStart: seconds(round.from),
      loopEnd: seconds(round.to),
    }),
  })
  const from = seconds(layer.from)
  if (goesRound) source.start(start, from)
  else source.start(start, from, Math.max(0, seconds(layer.to) - from))
  const output = shaped(context, layer, midi, start)
  source.connect(output)
  return { sources: [source], output }
}

// Starts a note in these layers, each let go as its own envelope says.
export function startLayers(
  context: BaseAudioContext,
  destination: AudioNode,
  layers: PlayedLayer[],
  note: Parameters<typeof ringing>[3] & { midi: number; breathSeconds: number },
): Voice {
  const voices = layers.flatMap((layer) => {
    const tone = layerTone(context, layer, note.midi, note.start)
    if (!tone) return []
    return ringing(context, destination, tone, note, {
      seconds: layer.envelope.release,
      breathSeconds: note.breathSeconds,
      isByDecibels: true,
    })
  })
  return {
    releaseAt: (time) => {
      for (const voice of voices) voice.releaseAt(time)
    },
    bend: (bends) => {
      for (const voice of voices) voice.bend(bends)
    },
    cancel: () => {
      for (const voice of voices) voice.cancel()
    },
  }
}
