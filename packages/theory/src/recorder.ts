// Which holes to cover for a note on a recorder.

import {
  CLEF_SOUNDS,
  midiNumber,
  parsePitchClass,
  type Clef,
  type Pitch,
} from '@gakufu/core'
import type { Chord } from './chord.ts'
import { pianoShapes } from './piano.ts'
import {
  modulo,
  moveOctaves,
  pitchAtOrAbove,
  semitoneOf,
} from './pitchClass.ts'
import {
  ALTO_BAROQUE,
  ALTO_GERMAN,
  SOPRANO_BAROQUE,
  SOPRANO_GERMAN,
  type ChartRow,
} from './recorderChart.ts'

export type RecorderSize = 'soprano' | 'alto'
export type RecorderSystem = 'baroque' | 'german'
export type Recorder = { size: RecorderSize; system: RecorderSystem }

// Holes 6 and 7 are each a pair of small holes, and half is one of the
// pair closed. For the thumb, half is the hole pinched partly open.
export type Hole = 'open' | 'half' | 'closed'

export type Fingering = {
  thumb: Hole
  // Holes 1 to 7, from the mouthpiece down.
  holes: Hole[]
  bellClosed: boolean
}

export type RecorderNote = {
  asked: Pitch
  // The pitch the fingerings are for: the one asked for, or the nearest
  // octave of it that the chart has.
  played: Pitch
  problem?: 'too low' | 'too high' | 'not in the chart'
  // The usual fingering first, then any alternative the chart gives.
  fingerings: Fingering[]
}

// The lowest note each size sounds: C5 on a soprano, F4 on an alto.
const LOWEST_NOTE: Record<RecorderSize, number> = { soprano: 72, alto: 65 }

const CHARTS: Record<RecorderSize, Record<RecorderSystem, ChartRow[]>> = {
  soprano: { baroque: SOPRANO_BAROQUE, german: SOPRANO_GERMAN },
  alto: { baroque: ALTO_BAROQUE, german: ALTO_GERMAN },
}

function readHole(mark: string): Hole {
  switch (mark) {
    case 'x':
      return 'closed'
    case 'o':
      return 'open'
    case '/':
      return 'half'
    default:
      throw new RangeError(`"${mark}" is no mark for a hole`)
  }
}

function readFingering({ holes, bellClosed }: ChartRow): Fingering {
  const [thumb = 'open', ...others] = Array.from(holes, readHole)
  return { thumb, holes: others, bellClosed: bellClosed ?? false }
}

// The chart's octaves turn over at the instrument's lowest note, so a note
// is placed by how far its name lies above that note.
function chartMidi({ note, octave }: ChartRow, lowest: number): number {
  const name = parsePitchClass(note)
  if (!name) throw new RangeError(`"${note}" is no note`)
  const aboveLowest = modulo(semitoneOf(name.pitch) - lowest, 12)
  return lowest + aboveLowest + 12 * (octave - 1)
}

function readChart({ size, system }: Recorder): Map<number, Fingering[]> {
  const chart = new Map<number, Fingering[]>()
  for (const row of CHARTS[size][system]) {
    const midi = chartMidi(row, LOWEST_NOTE[size])
    chart.set(midi, [...(chart.get(midi) ?? []), readFingering(row)])
  }
  return chart
}

function problemWith(
  midi: number,
  chart: Map<number, Fingering[]>,
): RecorderNote['problem'] {
  if (chart.has(midi)) return undefined
  if (midi < Math.min(...chart.keys())) return 'too low'
  if (midi > Math.max(...chart.keys())) return 'too high'
  return 'not in the chart'
}

export function recorderNote(pitch: Pitch, recorder: Recorder): RecorderNote {
  const chart = readChart(recorder)
  const midi = midiNumber(pitch)
  const [nearest] = [...chart.keys()]
    .filter((candidate) => modulo(candidate - midi, 12) === 0)
    .toSorted((a, b) => Math.abs(a - midi) - Math.abs(b - midi))
  if (nearest === undefined) {
    throw new RangeError(`The chart has no octave of MIDI note ${midi}`)
  }
  const problem = problemWith(midi, chart)
  return {
    asked: pitch,
    played: moveOctaves(pitch, (nearest - midi) / 12),
    ...(problem && { problem }),
    fingerings: chart.get(nearest) ?? [],
  }
}

// A chord's tones from its bass up, starting in the recorder's lowest
// octave: a recorder plays them one after another.
export function recorderArpeggio(chord: Chord, { size }: Recorder): Pitch[] {
  const pitches = pianoShapes(chord)[0]?.pitches ?? []
  const [bass] = pitches
  if (!bass) return []
  const start = pitchAtOrAbove(bass, LOWEST_NOTE[size])
  return pitches.map((pitch) => moveOctaves(pitch, start.octave - bass.octave))
}

// The pitch a recorder sounds for a note its player reads from a staff.
// The staff shows a note an octave away from its sound under an octave
// clef, and a soprano sounds an octave above what it reads, so a soprano
// plays a plain treble staff an octave up, its own clef as stored, and a
// guitar's staff two octaves up. Nobody reads a bass staff on these
// recorders, so its notes stay where they sound.
export function soundedOnRecorder(
  pitch: Pitch,
  recorder: Recorder,
  clef: Clef,
): Pitch {
  if (clef === 'bass') return pitch
  const sounds = recorder.size === 'soprano' ? 1 : 0
  return { ...pitch, octave: pitch.octave - CLEF_SOUNDS[clef] + sounds }
}
