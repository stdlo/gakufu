// What a part is, read before its measures: the instrument it becomes,
// which of its staves are kept, and how far its notes sound from where
// they are written.

import {
  STANDARD_GUITAR_TUNING,
  type Instrument,
  type KeySignature,
  type Part,
} from '../model.ts'
import {
  intervalFittingKeys,
  intervalForSemitones,
  midiNumber,
  type Interval,
} from '../pitch.ts'
import { checkStaffCount, checkTransposition } from './limits.ts'
import { readKey, readPitch } from './readValues.ts'
import type { Reporter } from './report.ts'
import {
  childNumber,
  childrenNamed,
  childText,
  descendants,
  toNumber,
  type XmlElement,
} from './xml.ts'

export const MAX_STAVES = 2
const OCTAVE_DOWN: Interval = { steps: -7, semitones: -12 }
const AS_WRITTEN: Interval = { steps: 0, semitones: 0 }

export const INSTRUMENT_NAMES: Record<Instrument, RegExp> = {
  piano: /pian|klavier/i,
  recorder: /recorder|blockfl/i,
  guitar: /guitar|gitar|gitaar|chitarr/i,
}
export const ALTO_RECORDER_NAME = /\b(alto|treble) recorder/i

export type PartSetup = {
  // The part with its staves still to be filled.
  part: Part
  // The numbers in the file of the staves that are kept, top first.
  staffNumbers: number[]
  // Those of its tablature staves, when it is a guitar part with a staff of
  // notation too.
  tabStaffNumbers: number[]
  // How far notes sound from where they are written, until a `transpose`
  // element says otherwise.
  transposition: Interval
  // Every key the part is written in.
  writtenKeys: KeySignature[]
}

function isGuitarProgram(program: XmlElement): boolean {
  const number = toNumber(program.text)
  return number !== undefined && number >= 25 && number <= 32
}

// Tab lines are counted from the bottom, where the lowest string is.
function readTuning(part: XmlElement): number[] | undefined {
  const tunings = descendants(part, 'staff-details').map((details) =>
    childrenNamed(details, 'staff-tuning')
      .toSorted(
        (a, b) =>
          Number(a.attributes['line'] ?? 0) - Number(b.attributes['line'] ?? 0),
      )
      .flatMap((tuning) => {
        const pitch = readPitch(tuning, 'tuning-')
        return pitch ? [midiNumber(pitch)] : []
      }),
  )
  return tunings.find((tuning) => tuning.length > 0)
}

function staffCount(part: XmlElement): number {
  const numbers = [
    ...descendants(part, 'staves'),
    ...childrenNamed(part, 'measure').flatMap((measure) =>
      childrenNamed(measure, 'note').flatMap((note) =>
        childrenNamed(note, 'staff'),
      ),
    ),
  ].map((counted) => toNumber(counted.text) ?? 1)
  const count = numbers.reduce((most, number) => Math.max(most, number), 1)
  checkStaffCount(count)
  return count
}

export function staffNumberOf(clef: XmlElement): number {
  return toNumber(clef.attributes['number']) ?? 1
}

export function setUpPart(
  part: XmlElement,
  description: XmlElement | undefined,
  reporter: Reporter,
): PartSetup {
  const clefs = descendants(part, 'clef')
  const tabStaves = new Set(
    clefs
      .filter((clef) => childText(clef, 'sign') === 'TAB')
      .map(staffNumberOf),
  )
  const allStaves = Array.from(
    { length: staffCount(part) },
    (_, index) => index + 1,
  )
  const notationStaves = allStaves.filter((number) => !tabStaves.has(number))
  // A part written only in tablature still has its pitches, so its first
  // staff is read as notation.
  const isOnlyTab = notationStaves.length === 0
  const readable = isOnlyTab ? allStaves.slice(0, 1) : notationStaves
  const staffNumbers = readable.slice(0, MAX_STAVES)
  if (readable.length > MAX_STAVES) {
    reporter.dropped(
      'Staves past the second in a part',
      0,
      readable.length - MAX_STAVES,
    )
  }

  const tuning = readTuning(part)
  const partName = childText(description, 'part-name') ?? ''
  const names = [
    partName,
    ...(description ? descendants(description, 'instrument-name') : []).map(
      (instrument) => instrument.text,
    ),
  ]
  const programs = description ? descendants(description, 'midi-program') : []
  const isGuitar =
    tabStaves.size > 0 ||
    tuning !== undefined ||
    names.some((name) => INSTRUMENT_NAMES.guitar.test(name)) ||
    programs.some(isGuitarProgram)
  let instrument: Instrument = isGuitar ? 'guitar' : 'recorder'
  if (staffNumbers.length === MAX_STAVES) instrument = 'piano'
  if (!INSTRUMENT_NAMES[instrument].test(partName)) {
    const shown = partName.replace(/\s+/g, ' ') || 'without a name'
    reporter.changed(`The part ${shown}, now a ${instrument} part`, 0)
  }

  if (tabStaves.size > 0 && instrument !== 'guitar') {
    reporter.dropped('Tablature staves', 0, tabStaves.size)
  }

  // Guitar music sounds an octave below a plain treble clef even when the
  // file leaves that unsaid. A transposition or an octave clef says it.
  const saysOctave =
    descendants(part, 'transpose').length > 0 ||
    clefs.some((clef) => childNumber(clef, 'clef-octave-change'))
  const isOctaveUnsaid = instrument === 'guitar' && !isOnlyTab && !saysOctave

  const setup: PartSetup = {
    part: { instrument, staves: [] },
    staffNumbers,
    tabStaffNumbers:
      instrument === 'guitar' && !isOnlyTab ? [...tabStaves] : [],
    transposition: isOctaveUnsaid ? OCTAVE_DOWN : AS_WRITTEN,
    writtenKeys: descendants(part, 'key').flatMap((key) => {
      const signature = readKey(key)
      return signature ? [signature] : []
    }),
  }
  if (instrument === 'guitar') {
    setup.part.tuning = tuning ?? [...STANDARD_GUITAR_TUNING]
    const capo = descendants(part, 'capo')
      .map((element) => toNumber(element.text))
      .find((fret) => fret !== undefined)
    if (capo) setup.part.capo = capo
    if (tabStaves.size > 0) setup.part.showTab = true
  }
  if (instrument === 'recorder') {
    const sounds = description
      ? descendants(description, 'instrument-sound')
      : []
    const isAlto =
      ALTO_RECORDER_NAME.test(partName) ||
      sounds.some((sound) => sound.text.includes('recorder.alto'))
    setup.part.recorder = {
      size: isAlto ? 'alto' : 'soprano',
      system: 'baroque',
    }
  }
  return setup
}

// The interval from written to sounding pitch in a `transpose` element,
// spelled so that no key of the part passes seven sharps or flats.
export function readTransposition(
  transpose: XmlElement,
  writtenKeys: KeySignature[],
): Interval {
  const chromatic = Math.round(childNumber(transpose, 'chromatic') ?? 0)
  const octaves = Math.round(childNumber(transpose, 'octave-change') ?? 0)
  const semitones = chromatic + octaves * 12
  checkTransposition(semitones)
  const key = writtenKeys[0] ?? { fifths: 0, mode: 'major' }
  const diatonic = childNumber(transpose, 'diatonic')
  // Steps that don't go with the semitones name an interval that can't be
  // written, and are worked out from the semitones instead.
  const steps =
    diatonic !== undefined && Math.abs(diatonic - (chromatic * 7) / 12) < 1.5
      ? diatonic
      : intervalForSemitones(chromatic, key).steps
  return intervalFittingKeys(
    {
      steps: Math.round(steps) + octaves * 7,
      semitones,
    },
    writtenKeys,
  )
}
