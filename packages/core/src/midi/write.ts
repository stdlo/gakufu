// The bytes of a Standard MIDI File, which every export of one is made of.

import type { KeySignature, TimeSignature } from '../model.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'

// A file counts time in parts of a quarter, at most 32,767 of them. The
// model's own count fits, so every length it has is exact in the file.
export const DIVISION = TICKS_PER_QUARTER

// The slowest tempo three bytes of microseconds can say, somewhat under four
// quarters a minute.
const MOST_MICROSECONDS = 0xffffff

export type TrackEvent = { tick: number; bytes: number[] }

// A number in as many bytes as the format gives it, the highest first.
function fixed(value: number, length: number): number[] {
  return Array.from(
    { length },
    (_, index) => Math.floor(value / 256 ** (length - 1 - index)) % 256,
  )
}

// A variable-length quantity: seven bits to a byte, the high bit set on
// every byte but the last.
function quantity(value: number): number[] {
  const bytes = [value % 128]
  let left = Math.floor(value / 128)
  while (left > 0) {
    bytes.unshift((left % 128) + 128)
    left = Math.floor(left / 128)
  }
  return bytes
}

function meta(kind: number, data: number[]): number[] {
  return [0xff, kind, ...quantity(data.length), ...data]
}

export function trackName(name: string): number[] {
  return meta(0x03, [...new TextEncoder().encode(name)])
}

const END_OF_TRACK = meta(0x2f, [])

function chunk(kind: string, data: number[]): number[] {
  const name = [...kind].map((letter) => letter.charCodeAt(0))
  return name.concat(fixed(data.length, 4), data)
}

// A track that lasts until `end`. Events must be in the order of their
// ticks. Each message is written whole, without running status.
export function writeTrack(events: TrackEvent[], end: number): number[] {
  const data: number[] = []
  let at = 0
  for (const { tick, bytes } of [
    ...events,
    { tick: end, bytes: END_OF_TRACK },
  ]) {
    data.push(...quantity(tick - at), ...bytes)
    at = tick
  }
  return chunk('MTrk', data)
}

export function tempoEvent(tempo: number): number[] {
  const microseconds = Math.round(60_000_000 / tempo)
  return meta(0x51, fixed(Math.min(MOST_MICROSECONDS, microseconds), 3))
}

// The second number is a power of two, the third says how many 24ths of a
// quarter a metronome waits between clicks, and the last that a quarter is
// eight 32nds.
export function timeEvent({ beats, beatType }: TimeSignature): number[] {
  const click = Math.max(1, Math.round(96 / beatType))
  return meta(0x58, [beats, Math.log2(beatType), click, 8])
}

export function keyEvent({ fifths, mode }: KeySignature): number[] {
  return meta(0x59, [(fifths + 256) % 256, mode === 'minor' ? 1 : 0])
}

// A whole file of format 1, of its tracks.
export function midiFile(tracks: number[][]): Uint8Array<ArrayBuffer> {
  const header = chunk('MThd', [
    ...fixed(1, 2),
    ...fixed(tracks.length, 2),
    ...fixed(DIVISION, 2),
  ])
  return new Uint8Array(header.concat(...tracks))
}
