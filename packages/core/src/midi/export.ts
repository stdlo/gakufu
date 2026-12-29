// A score as a format 1 Standard MIDI File: a track of tempos, time
// signatures, and keys, then one track for each part.
//
// It is written out as it is played, with its repeats unfolded. MIDI has no
// repeat signs, and whoever opens the file wants to hear the piece or play
// along with it. MusicXML is the export that keeps the page as it reads.

import type { MeasureMeta, Part, Score } from '../model.ts'
import { instrumentOf } from '../musicxml/export.ts'
import { DEFAULT_VELOCITY } from '../loudness.ts'
import {
  performScore,
  tempoChanges,
  ticksPlayed,
  type PerformedMeasure,
} from '../performance.ts'
import { soundedNotes } from '../playedString.ts'
import { TICKS_PER_QUARTER } from '../ticks.ts'
import { barAt, timeLasting } from './bars.ts'
import { onOneKeyboard } from './keyboard.ts'
import type { MidiNote, MidiPedal } from './read.ts'

// A file counts time in parts of a quarter, at most 32,767 of them. The
// model's own count fits, so every length it has is exact in the file.
const DIVISION = TICKS_PER_QUARTER

const DRUM_CHANNEL = 9
const CHANNELS = 16

// The slowest tempo three bytes of microseconds can say, somewhat under four
// quarters a minute.
const MOST_MICROSECONDS = 0xffffff

type TrackEvent = { tick: number; bytes: number[] }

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

function trackName(name: string): number[] {
  return meta(0x03, [...new TextEncoder().encode(name)])
}

const END_OF_TRACK = meta(0x2f, [])

function chunk(kind: string, data: number[]): number[] {
  const name = [...kind].map((letter) => letter.charCodeAt(0))
  return name.concat(fixed(data.length, 4), data)
}

// A track that lasts until `end`. Events must be in the order of their
// ticks. Each message is written whole, without running status.
function writeTrack(events: TrackEvent[], end: number): number[] {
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

// A measure as it is played, counted in ticks.
type Bar = PerformedMeasure & { tick: number; ticks: number }

function inTicks(measures: PerformedMeasure[]): Bar[] {
  let tick = 0
  return measures.map((played) => {
    const ticks = ticksInto(played, played.start + played.length)
    const bar = { ...played, tick, ticks }
    tick += ticks
    return bar
  })
}

// The performance's seconds are worked out from whole ticks, so rounding
// gives those ticks back.
function ticksInto(measure: PerformedMeasure, seconds: number): number {
  return Math.round(ticksPlayed(measure, seconds))
}

// The tick of a moment in the performance.
function tickAt(bars: Bar[], seconds: number): number {
  const bar = bars[barAt(bars, seconds)]
  return bar ? bar.tick + ticksInto(bar, seconds) : 0
}

function tempoEvent(tempo: number): number[] {
  const microseconds = Math.round(60_000_000 / tempo)
  return meta(0x51, fixed(Math.min(MOST_MICROSECONDS, microseconds), 3))
}

// The signature of a measure as long as it is played: a pickup in four-four
// is written as one-four, or every barline after it would be out of place.
function timeOf({ time }: MeasureMeta, ticks: number): MeasureMeta['time'] {
  const isFull = ticks * time.beatType === time.beats * DIVISION * 4
  return isFull ? time : (timeLasting(ticks) ?? time)
}

// The second number is a power of two, the third says how many 24ths of a
// quarter a metronome waits between clicks, and the last that a quarter is
// eight 32nds.
function timeEvent({ beats, beatType }: MeasureMeta['time']): number[] {
  const click = Math.max(1, Math.round(96 / beatType))
  return meta(0x58, [beats, Math.log2(beatType), click, 8])
}

function keyEvent({ fifths, mode }: MeasureMeta['key']): number[] {
  return meta(0x59, [(fifths + 256) % 256, mode === 'minor' ? 1 : 0])
}

// The track every part follows. What a measure says is written where it is
// not what the one played before it said. A fermata is a slower tempo for
// as long as it holds, which is how a MIDI file says one, and a "rit." or
// an "accel." is a tempo for each of its steps.
function conductorTrack(score: Score, bars: Bar[], end: number): number[] {
  const events: TrackEvent[] = [{ tick: 0, bytes: trackName(score.title) }]
  let said: string[] = []
  for (const bar of bars) {
    const { measure, tick, ticks, tempo } = bar
    const written = score.measures[measure]
    if (!written) continue
    const now = [
      timeEvent(timeOf(written, ticks)),
      keyEvent(written.key),
      tempoEvent(tempo),
    ]
    now.forEach((bytes, index) => {
      if (bytes.join() !== said[index]) events.push({ tick, bytes })
    })
    said = now.map((bytes) => bytes.join())
    for (const { from, tempo: changed } of tempoChanges(bar)) {
      const isFirstTempo = from === 0 && changed === tempo
      if (isFirstTempo) continue
      const bytes = tempoEvent(changed)
      events.push({ tick: tick + from, bytes })
      // The next measure says its tempo again unless this one ends in it.
      said[2] = bytes.join()
    }
  }
  return writeTrack(events, end)
}

// The sustain pedal's controller, and its values when down and when up.
const SUSTAIN_PEDAL = 64
const PEDAL_DOWN = 127
const PEDAL_UP = 0

const MOST_VELOCITY = 127

// A note with how hard it is struck, of 127.
type StruckNote = MidiNote & { velocity: number }

function partTrack(
  part: Part,
  index: number,
  notes: StruckNote[],
  pedals: MidiPedal[],
  end: number,
): number[] {
  const { name, program } = instrumentOf(part)
  // Each part has a channel to itself as far as there are enough, and none
  // has the drums'.
  const own = index % (CHANNELS - 1)
  const channel = own < DRUM_CHANNEL ? own : own + 1
  const struck = onOneKeyboard(notes)
  const pedal = (tick: number, value: number) => ({
    tick,
    bytes: [0xb0 + channel, SUSTAIN_PEDAL, value],
  })
  // A note's end comes before one that starts at the same time, or it would
  // silence a note repeated on its key. The pedal lifts after the notes it
  // held end and goes down before the next are struck, so a retake lets
  // the old notes go and catches the new.
  const events = [
    ...struck.map(({ end: tick, midi }) => ({
      tick,
      bytes: [0x80 + channel, midi, 0],
    })),
    ...pedals.map(({ up }) => pedal(up, PEDAL_UP)),
    ...pedals.map(({ down }) => pedal(down, PEDAL_DOWN)),
    ...struck.map(({ start: tick, midi, velocity }) => ({
      tick,
      bytes: [0x90 + channel, midi, velocity],
    })),
  ].toSorted((a, b) => a.tick - b.tick)
  return writeTrack(
    [
      { tick: 0, bytes: trackName(name) },
      { tick: 0, bytes: [0xc0 + channel, program - 1] },
      ...events,
    ],
    end,
  )
}

export function exportMidi(score: Score): Uint8Array<ArrayBuffer> {
  const { notes, measures, pedals } = performScore(score)
  const bars = inTicks(measures)
  const last = bars.at(-1)
  const end = last ? last.tick + last.ticks : 0
  const byPart = Map.groupBy(notes, ({ source }) => source.part)
  const tracks = score.parts.map((part, index) =>
    partTrack(
      part,
      index,
      (byPart.get(index) ?? []).flatMap((note) => {
        const { velocity = DEFAULT_VELOCITY } = note
        const struck = Math.min(
          MOST_VELOCITY,
          Math.max(1, Math.round(velocity)),
        )
        // A MIDI file has no string that goes on ringing, so each note a
        // finger goes on to is a note of its own.
        return soundedNotes(note).map(({ start, end, midi }) => ({
          start: tickAt(bars, start),
          end: tickAt(bars, end),
          midi,
          velocity: struck,
        }))
      }),
      pedals
        .filter((pedal) => pedal.part === index)
        .map(({ down, up }) => ({
          down: tickAt(bars, down),
          up: tickAt(bars, up),
        })),
      end,
    ),
  )
  const header = chunk('MThd', [
    ...fixed(1, 2),
    ...fixed(tracks.length + 1, 2),
    ...fixed(DIVISION, 2),
  ])
  return new Uint8Array(
    header.concat(conductorTrack(score, bars, end), ...tracks),
  )
}
