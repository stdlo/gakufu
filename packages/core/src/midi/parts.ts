// Which of a MIDI file's lines make up each part, and what the part is
// written for.

import { HOME_CLEFS, newPartSettings } from '../measures.ts'
import type { Clef, Instrument, Part } from '../model.ts'
import { ALTO_RECORDER_NAME, INSTRUMENT_NAMES } from '../musicxml/partSetup.ts'
import type { Reporter } from '../musicxml/report.ts'
import type { MidiLine, MidiNote, MidiPedal } from './read.ts'

export type PartPlan = {
  // The part with its staves still to be filled.
  part: Part
  staves: { clef: Clef; notes: MidiNote[] }[]
  // Where a piano's sustain pedal is down, in the order it goes down.
  pedals: MidiPedal[]
}

const DRUM_CHANNEL = 9
const MIDDLE_C = 60
// Where a soprano recorder's notes start.
const SOPRANO_LOWEST = 72

// The first and last General MIDI program of each instrument's family,
// counted from 0.
const PROGRAMS: Record<Instrument, [number, number]> = {
  piano: [0, 7],
  recorder: [74, 74],
  guitar: [24, 31],
}
const INSTRUMENTS: Instrument[] = ['guitar', 'recorder', 'piano']

// The instrument a line says it is for, by its name before its program.
function statedInstrument({ name, program }: MidiLine): Instrument | undefined {
  return (
    INSTRUMENTS.find((one) => name && INSTRUMENT_NAMES[one].test(name)) ??
    INSTRUMENTS.find((one) => {
      const [first, last] = PROGRAMS[one]
      return program !== undefined && program >= first && program <= last
    })
  )
}

// A line that names no program is played on a piano. Any other instrument
// becomes the one written on a single staff with no strings.
function instrumentFor(line: MidiLine): Instrument {
  const played = line.program === undefined ? 'piano' : 'recorder'
  return statedInstrument(line) ?? played
}

const HAND_NAME = /\b(left|right|lh|rh|l\.h|r\.h|upper|lower)\b/i

// Whether two piano lines are the two hands of one piano: they share a
// channel or a track, or their names say so.
function areHands(a: MidiLine, b: MidiLine): boolean {
  if (instrumentFor(a) !== 'piano' || instrumentFor(b) !== 'piano') return false
  const isNamedPiano = INSTRUMENT_NAMES.piano.test(a.name ?? '')
  return (
    a.channel === b.channel ||
    a.track === b.track ||
    (isNamedPiano && a.name === b.name) ||
    (HAND_NAME.test(a.name ?? '') && HAND_NAME.test(b.name ?? ''))
  )
}

function middleMidi(notes: MidiNote[]): number {
  const midis = notes.map(({ midi }) => midi).toSorted((a, b) => a - b)
  return midis[Math.floor(midis.length / 2)] ?? MIDDLE_C
}

// The notes of two hands that came as one line, for the upper staff and
// for the lower: those from middle C up, and those below it.
export function splitHands<T extends { midi: number }>(notes: T[]): [T[], T[]] {
  return [
    notes.filter(({ midi }) => midi >= MIDDLE_C),
    notes.filter(({ midi }) => midi < MIDDLE_C),
  ]
}

function handStaves(hands: MidiLine[]): MidiNote[][] {
  const [first, second] = hands.map(({ notes }) => notes)
  if (first && second) {
    return middleMidi(first) >= middleMidi(second)
      ? [first, second]
      : [second, first]
  }
  return splitHands(first ?? [])
}

// The pedal of a piano whose hands are on two lines. Either line may have it,
// or both the same.
function onePedal(pedals: MidiPedal[]): MidiPedal[] {
  const joined: MidiPedal[] = []
  for (const { down, up } of pedals.toSorted((a, b) => a.down - b.down)) {
    const last = joined.at(-1)
    if (last && down < last.up) last.up = Math.max(last.up, up)
    else joined.push({ down, up })
  }
  return joined
}

function planPiano(hands: MidiLine[]): PartPlan {
  const [upper = [], lower = []] = handStaves(hands)
  const [upperClef = 'treble', lowerClef = 'bass'] = HOME_CLEFS.piano
  return {
    part: { instrument: 'piano', staves: [] },
    staves: [
      { clef: upperClef, notes: upper },
      { clef: lowerClef, notes: lower },
    ],
    pedals: onePedal(hands.flatMap(({ pedals = [] }) => pedals)),
  }
}

function planGuitar({ notes }: MidiLine): PartPlan {
  return {
    part: { instrument: 'guitar', staves: [], ...newPartSettings('guitar') },
    staves: HOME_CLEFS.guitar.map((clef) => ({ clef, notes })),
    pedals: [],
  }
}

function planRecorder(line: MidiLine): PartPlan {
  const { name = '', notes } = line
  const size = ALTO_RECORDER_NAME.test(name) ? 'alto' : 'soprano'
  // A soprano recorder's own notes are written an octave lower than they
  // sound. Other instruments' music, which ends up here too, is not.
  const isSoprano =
    size === 'soprano' &&
    statedInstrument(line) === 'recorder' &&
    notes.every(({ midi }) => midi >= SOPRANO_LOWEST)
  const plain = middleMidi(notes) < MIDDLE_C ? 'bass' : 'treble'
  return {
    part: {
      instrument: 'recorder',
      staves: [],
      recorder: { size, system: 'baroque' },
    },
    staves: [{ clef: isSoprano ? 'treble8va' : plain, notes }],
    pedals: [],
  }
}

export function planParts(lines: MidiLine[], reporter: Reporter): PartPlan[] {
  const drums = lines.filter(({ channel }) => channel === DRUM_CHANNEL)
  const hits = drums.reduce((sum, { notes }) => sum + notes.length, 0)
  if (hits > 0) reporter.dropped('Drum notes', 0, hits)

  const plans: PartPlan[] = []
  const tuned = lines.filter(
    ({ channel, notes }) => channel !== DRUM_CHANNEL && notes.length > 0,
  )
  let index = 0
  while (index < tuned.length) {
    const [line, after] = tuned.slice(index, index + 2)
    if (!line) break
    const hands = after && areHands(line, after) ? [line, after] : [line]
    const instrument = instrumentFor(line)
    if (!statedInstrument(line)) {
      const shown = line.name?.replace(/\s+/g, ' ') ?? 'without a name'
      reporter.changed(`The part ${shown}, now a ${instrument} part`, 0)
    }
    if (instrument !== 'piano' && line.pedals) {
      reporter.dropped(
        'Pedal marks on a part that is no piano’s',
        0,
        line.pedals.length,
      )
    }
    if (instrument === 'piano') plans.push(planPiano(hands))
    else if (instrument === 'guitar') plans.push(planGuitar(line))
    else plans.push(planRecorder(line))
    index += hands.length
  }
  return plans
}
