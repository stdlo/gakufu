// One event as VexFlow's note: its heads, rests, dots, and stem, with the
// signs before its heads and its articulations.

import {
  midiNumber,
  type Alter,
  type Clef,
  type DurationBase,
  type Event,
  type Pitch,
  type TremoloStrokes,
} from '@gakufu/core'
import {
  Accidental as AccidentalSign,
  AlternatingTremolo,
  Articulation,
  Dot,
  Modifier,
  StaveNote,
  Stem,
} from 'vexflow/bravura'
import type { Accidental } from './accidentals.ts'
import { vexClef } from './clefs.ts'

const DURATION = {
  whole: 'w',
  half: 'h',
  quarter: 'q',
  eighth: '8',
  '16th': '16',
  '32nd': '32',
  '64th': '64',
} as const

const ACCIDENTAL = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' }

const ARTICULATION = {
  staccato: 'a.',
  accent: 'a>',
  tenuto: 'a-',
  marcato: 'a^',
  staccatissimo: 'av',
} as const

// Where a rest sits: on the middle of the staff, a whole rest hanging from
// the line above, or with two voices, above the middle for the first and
// below it for the second.
function restKey(
  clef: Clef,
  base: DurationBase,
  voice: number,
  voices: number,
): string {
  const treble = clef !== 'bass'
  if (voices < 2 && base === 'whole') return treble ? 'd/5' : 'f/3'
  if (voices < 2) return treble ? 'b/4' : 'd/3'
  if (voice === 0) return treble ? 'f/5' : 'a/3'
  return treble ? 'e/4' : 'g/2'
}

// A pitch as VexFlow names the place it is drawn at. An octave clef draws
// its notes an octave from where they sound.
export function keyOf(pitch: Pitch, clef: Clef): string {
  const octaveUp = clef === 'treble8vb' ? 1 : clef === 'treble8va' ? -1 : 0
  return (
    pitch.step.toLowerCase() +
    ACCIDENTAL[pitch.alter] +
    '/' +
    (pitch.octave + octaveUp)
  )
}

// The sign of an accidental as VexFlow names it.
export function signOf(alter: Alter): string {
  return ACCIDENTAL[alter] || 'n'
}

export function struct(event: Event) {
  return {
    duration: DURATION[event.duration.base],
    dots: event.duration.dots,
  }
}

// The value each note of a tremolo between two notes is drawn with: the
// length of both.
const LENGTH_OF_BOTH: Partial<Record<DurationBase, DurationBase>> = {
  half: 'whole',
  quarter: 'half',
  eighth: 'quarter',
}

// `between` is the strokes of the tremolo between two notes that the event
// is one of. It is then drawn with the length of both, and keeps its own
// time.
export function staveNote(
  event: Event,
  clef: Clef,
  voice: number,
  voices: number,
  between?: TremoloStrokes,
): StaveNote {
  const isRest = event.notes.length === 0
  const sounding = event.notes.toSorted((a, b) => midiNumber(a) - midiNumber(b))
  const both = between && LENGTH_OF_BOTH[event.duration.base]
  const written = {
    ...struct(event),
    duration: DURATION[both ?? event.duration.base] + (isRest ? 'r' : ''),
    keys: isRest
      ? [restKey(clef, event.duration.base, voice, voices)]
      : sounding.map((pitch) => keyOf(pitch, clef)),
    clef: vexClef(clef),
    ...(voices > 1
      ? { stemDirection: voice === 0 ? Stem.UP : Stem.DOWN }
      : { autoStem: true }),
  }
  const note = new StaveNote(
    both ? AlternatingTremolo.endpoint(written, between) : written,
  )
  for (let dot = 0; dot < event.duration.dots; dot += 1) {
    Dot.buildAndAttach([note], { all: true })
  }
  // A rest that is not printed still takes its time, so the voice's later
  // notes stand on their beats.
  if (event.hidden) note.renderOptions.draw = false
  return note
}

// The articulations of a drawn note, on the side of its heads.
export function addArticulations(note: StaveNote, event: Event): void {
  for (const articulation of event.articulations ?? []) {
    note.addModifier(
      new Articulation(ARTICULATION[articulation]).setPosition(
        note.getStemDirection() === Stem.UP
          ? Modifier.Position.BELOW
          : Modifier.Position.ABOVE,
      ),
    )
  }
}

export function measureRest(clef: Clef): StaveNote {
  return new StaveNote({
    keys: [restKey(clef, 'whole', 0, 1)],
    duration: 'wr',
    clef: vexClef(clef),
    alignCenter: true,
  })
}

// The index of each note of an event among its noteheads, lowest first,
// which is how VexFlow numbers them.
export function headIndexes(event: Event): number[] {
  const order = event.notes
    .map((note, index) => ({ midi: midiNumber(note), index }))
    .toSorted((a, b) => a.midi - b.midi)
  const indexes: number[] = []
  order.forEach((entry, head) => {
    indexes[entry.index] = head
  })
  return indexes
}

// The signs before the heads of a drawn note. VexFlow numbers the heads
// from the lowest up.
export function addAccidentals(
  drawn: StaveNote,
  event: Event,
  accidentals: Accidental[],
): void {
  const heads = headIndexes(event)
  event.notes.forEach(({ alter }, index) => {
    const accidental = accidentals[index]
    if (!accidental) return
    const sign = new AccidentalSign(signOf(alter))
    if (accidental === 'courtesy') sign.setAsCautionary()
    drawn.addModifier(sign, heads[index])
  })
}
