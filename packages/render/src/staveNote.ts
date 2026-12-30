// One event as VexFlow's note: its heads, rests, dots, and stem, with the
// signs before its heads and its articulations.

import {
  durationTicks,
  isRest,
  LENGTH_OF_BOTH,
  midiNumber,
  NO_SHARPS_OR_FLATS,
  pitchAtStaffLine,
  slashLine,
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
  Fraction,
  Modifier,
  StaveNote,
  Stem,
} from 'vexflow/bravura'
import { vexClef } from './clefs.ts'
import { SPACE } from './space.ts'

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

// Where an event's heads are drawn, the lowest first.
function keysOf(
  event: Event,
  clef: Clef,
  voice: number,
  voices: number,
): string[] {
  if (event.slash) return [slashKey(clef, voice, voices)]
  if (isRest(event)) {
    return [restKey(clef, event.duration.base, voice, voices)]
  }
  return event.notes
    .toSorted((a, b) => midiNumber(a) - midiNumber(b))
    .map((pitch) => keyOf(pitch, clef))
}

// Which way stems go: away from the other voice, or as the heads of one voice
// have them.
function stemWay(voice: number, voices: number) {
  return voices > 1
    ? { stemDirection: voice === 0 ? Stem.UP : Stem.DOWN }
    : { autoStem: true }
}

// How much farther a slash reaches from its middle than a round head does.
const PAST_A_HEAD = 0.5 * SPACE

// A slash. VexFlow has articulations and slurs keep clear of a round head whose
// middle is where the stem starts, and the stem of a slash starts at its far
// end. So it is told of a round head that ends where the slash does.
class SlashNote extends StaveNote {
  override getStemExtents(): { topY: number; baseY: number } {
    const [middle = 0] = this.getYs()
    const baseY = middle + this.getStemDirection() * PAST_A_HEAD
    return { ...super.getStemExtents(), baseY }
  }
}

// A slash on a beat, which has no stem.
class StemlessSlash extends SlashNote {
  override hasStem(): boolean {
    return false
  }

  override getStemExtents(): { topY: number; baseY: number } {
    const [middle = 0] = this.getYs()
    const past = this.getStemDirection() * PAST_A_HEAD
    return { topY: middle - past, baseY: middle + past }
  }
}

function slashKey(clef: Clef, voice: number, voices: number): string {
  const line = slashLine(voice, voices)
  return keyOf(pitchAtStaffLine(clef, line, NO_SHARPS_OR_FLATS), clef)
}

// One slash is drawn on each beat whatever the beat is: solid, and with no dot
// where the beat has one.
function beatSlash(
  event: Event,
  clef: Clef,
  voice: number,
  voices: number,
): StaveNote {
  const whole = durationTicks({ base: 'whole', dots: 0 })
  return new StemlessSlash({
    keys: [slashKey(clef, voice, voices)],
    duration: `${DURATION.quarter}s`,
    durationOverride: new Fraction(durationTicks(event.duration), whole),
    clef: vexClef(clef),
    // VexFlow tells two voices apart by their stems, drawn or not.
    ...stemWay(voice, voices),
  })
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
  if (event.slash === 'beat') return beatSlash(event, clef, voice, voices)
  const both = between && LENGTH_OF_BOTH[event.duration.base]
  const kind = event.slash ? 's' : isRest(event) ? 'r' : ''
  const written = {
    ...struct(event),
    duration: DURATION[both ?? event.duration.base] + kind,
    keys: keysOf(event, clef, voice, voices),
    clef: vexClef(clef),
    ...stemWay(voice, voices),
  }
  const note = new (event.slash ? SlashNote : StaveNote)(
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

// The articulations of a drawn note, on the side of its heads. One in the space
// next to a slash has no room there to be taller than the space, as a wedge is,
// so it stands that much farther out.
export function addArticulations(note: StaveNote, event: Event): void {
  const isUnder = note.getStemDirection() === Stem.UP
  const { BELOW, ABOVE } = Modifier.Position
  for (const articulation of event.articulations ?? []) {
    const sign = new Articulation(ARTICULATION[articulation])
    sign.setPosition(isUnder ? BELOW : ABOVE)
    if (event.slash) {
      const more = Math.max(0, sign.getHeight() - SPACE)
      sign.setLayoutShiftY(isUnder ? more : -more)
    }
    note.addModifier(sign)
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
  shown: boolean[],
): void {
  const heads = headIndexes(event)
  event.notes.forEach(({ alter }, index) => {
    if (!shown[index]) return
    drawn.addModifier(new AccidentalSign(signOf(alter)), heads[index])
  })
}
