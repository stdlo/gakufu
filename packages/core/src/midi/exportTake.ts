// A take as a Standard MIDI File, with every note when and as long as it was
// played. Its tempos follow the player's beats, so another program shows the
// notes in their measures without having moved any.

import { DEFAULT_VELOCITY } from '../loudness.ts'
import { newPartSettings } from '../measures.ts'
import type { Instrument, KeySignature, TimeSignature } from '../model.ts'
import type { PlayedNote } from '../take/take.ts'
import { measureTicks } from '../ticks.ts'
import { partTrack } from './export.ts'
import {
  DIVISION,
  keyEvent,
  midiFile,
  tempoEvent,
  timeEvent,
  trackName,
  writeTrack,
} from './write.ts'

export type TakeMidi = {
  title: string
  instrument: Instrument
  key: KeySignature
  time: TimeSignature
  // The notes, with their times in quarter notes from the first downbeat.
  notes: PlayedNote[]
  // The tempo from each of these quarters on, in quarter notes a minute, and
  // from before all of them the first.
  tempos: { from: number; tempo: number }[]
}

export function exportTakeMidi(take: TakeMidi): Uint8Array<ArrayBuffer> {
  const { title, instrument, key, time, notes, tempos } = take
  const whole = measureTicks(time)
  const first = Math.min(0, ...notes.map(({ start }) => start * DIVISION))
  // What is played before the first downbeat has whole measures to be in.
  const before = Math.ceil(-first / whole) * whole
  const tickOf = (quarters: number) => Math.round(quarters * DIVISION) + before
  const played = notes.map(({ midi, start, end }) => ({
    midi,
    start: tickOf(start),
    end: Math.max(tickOf(start) + 1, tickOf(end)),
    velocity: DEFAULT_VELOCITY,
  }))
  const end = played.reduce((last, note) => Math.max(last, note.end), 0)
  const changes = tempos.map(({ from, tempo }, index) => ({
    tick: index === 0 ? 0 : Math.max(0, tickOf(from)),
    bytes: tempoEvent(tempo),
  }))
  const opening = [trackName(title), timeEvent(time), keyEvent(key)].map(
    (bytes) => ({ tick: 0, bytes }),
  )
  const part = { instrument, staves: [], ...newPartSettings(instrument) }
  return midiFile([
    writeTrack([...opening, ...changes], end),
    partTrack(part, 0, played, [], end),
  ])
}
