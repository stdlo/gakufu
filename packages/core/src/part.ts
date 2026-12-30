// Changes to what a part is written for: its instrument, and which
// recorder.

import { produce } from 'immer'
import { clefsIn, mapClefs } from './clefs.ts'
import {
  emptyStaffBeside,
  giveInstrument,
  notesIn,
  pitchesIn,
} from './instrumentChange.ts'
import { HOME_CLEFS, isEmpty } from './measures.ts'
import {
  handOf,
  partAt,
  type Clef,
  HIGHEST_OCTAVE,
  type ImportedSound,
  type Instrument,
  LOWEST_OCTAVE,
  type Part,
  type Score,
  type Sound,
  type Staff,
} from './model.ts'
import { CLEF_SOUNDS } from './staff.ts'
import { moveUnchecked } from './take/unsure.ts'

// Changes the instrument a part is written for. The page reads the same and
// the notes move to where the new instrument sounds them: a guitar an octave
// below a plain treble clef, a soprano recorder an octave above. Of a piano
// part's two staves the one that has nothing written on it is given up, and a
// part made a piano's has one staff as before. A staff keeps its octave lines,
// which move what is written under them as before, and a staff that is given
// up takes its own with it. Undefined for a part that can't be changed whole:
// one with both staves in use, one in the bass clef, which a recorder or
// guitar part is not written in, one whose staff changes clef along the way
// and has no one octave to move by, and one with a note that would leave the
// octaves one can be written in. `takeLine` makes a new score of such a part.
export function setInstrument(
  score: Score,
  partIndex: number,
  instrument: Instrument,
): Score | undefined {
  const part = score.parts[partIndex]
  if (!part) throw new RangeError(`No part ${partIndex}`)
  if (part.instrument === instrument) return score
  const inUse = part.staves.filter((staff) => !staff.measures.every(isEmpty))
  const music = inUse[0] ?? part.staves[0]
  const [home] = HOME_CLEFS[instrument]
  if (!music || !home) throw new RangeError(`Part ${partIndex} has no staff`)
  if (instrument !== 'piano') {
    if (inUse.length > 1 || clefsOf(music).includes('bass')) return undefined
  }
  const moves = new Set(
    clefsOf(music).map((clef) =>
      clef === 'bass' ? 0 : CLEF_SOUNDS[home] - CLEF_SOUNDS[clef],
    ),
  )
  const [octaves = 0] = moves
  if (moves.size > 1 || !staysInRange(music, octaves)) return undefined
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    const staff = changed?.staves[part.staves.indexOf(music)]
    if (!changed || !staff) return
    moveOctaves(staff, octaves, (clef) => (clef === 'bass' ? clef : home))
    giveInstrument(changed, staff, instrument)
    changed.staves = [staff]
  })
}

// Gives a piano part one staff or two. The staff it gains is empty, and the
// other hand's than the one it has. The one it gives up has nothing written on
// it, and the one it keeps stays its hand's. Undefined where both staves have, for they can't be made one.
export function setStaffCount(
  score: Score,
  partIndex: number,
  count: 1 | 2,
): Score | undefined {
  const part = partAt(score, partIndex)
  if (part.instrument !== 'piano') {
    throw new RangeError(`Part ${partIndex} is not a piano part`)
  }
  const [upper, lower] = part.staves
  if (!upper || part.staves.length === count) return score
  if (!lower) {
    const isLeft = handOf(part, 0) === 'left'
    const added = emptyStaffBeside(score, upper, isLeft ? 'treble' : 'bass')
    return produce(score, (draft) => {
      const changed = partAt(draft, partIndex)
      changed.staves = isLeft ? [added, upper] : [upper, added]
      delete changed.hand
    })
  }
  const kept = [upper, lower].filter(({ measures }) => !measures.every(isEmpty))
  if (kept.length > 1) return undefined
  const only = kept[0] ?? upper
  const hand = only === lower ? 'left' : 'right'
  return produce(score, (draft) => {
    const changed = partAt(draft, partIndex)
    changed.staves = [only]
    if (handOf(changed, 0) !== hand) changed.hand = hand
  })
}

// Every clef a staff is under, at a barline or inside a measure.
function clefsOf(staff: Staff): Clef[] {
  return staff.measures.flatMap(clefsIn)
}

// Which way an edit has put a note past the octaves one can be written in.
// Only the measures the edit changed are looked at: it left the others as
// they were.
export function pastWritableOctaves(
  score: Score,
  before: Score,
): 'low' | 'high' | undefined {
  const octaves = score.parts.flatMap((part, partIndex) =>
    part.staves.flatMap((staff, staffIndex) => {
      const old = before.parts[partIndex]?.staves[staffIndex]
      if (staff === old) return []
      return staff.measures
        .filter((measure, index) => measure !== old?.measures[index])
        .flatMap(notesIn)
        .map(({ octave }) => octave)
    }),
  )
  if (octaves.some((octave) => octave < LOWEST_OCTAVE)) return 'low'
  return octaves.some((octave) => octave > HIGHEST_OCTAVE) ? 'high' : undefined
}

function staysInRange(staff: Staff, octaves: number): boolean {
  return staff.measures
    .flatMap(pitchesIn)
    .every(
      ({ octave }) =>
        octave + octaves >= LOWEST_OCTAVE && octave + octaves <= HIGHEST_OCTAVE,
    )
}

// Moves every note of a staff by octaves, and gives each measure the
// clef `clefFor` makes of its own.
function moveOctaves(
  staff: Staff,
  octaves: number,
  clefFor: (clef: Clef) => Clef,
): void {
  for (const measure of staff.measures) {
    mapClefs(measure, clefFor)
    moveUnchecked(measure, () => {
      for (const pitch of pitchesIn(measure)) pitch.octave += octaves
    })
  }
}

type RecorderOf = NonNullable<Part['recorder']>

// Says how a recorder part is fingered. A part that is not a recorder's
// is left as it is.
export function setRecorderSystem(
  score: Score,
  partIndex: number,
  system: RecorderOf['system'],
): Score {
  return produce(score, (draft) => {
    const recorder = draft.parts[partIndex]?.recorder
    if (recorder) recorder.system = system
  })
}

// Changes which recorder a part is for. A soprano's music is written an
// octave below where it sounds and an alto's where it sounds, so the
// whole part moves an octave and its clef changes with it: the page
// reads the same, and it sounds as that recorder does. A soprano part
// under a plain treble clef, as an import leaves one, is taken as
// written and moved up to where it sounds. Undefined for a part that is
// not all under one of those two clefs, whose notes have no one octave
// to move by.
export function setRecorderSize(
  score: Score,
  partIndex: number,
  size: RecorderOf['size'],
): Score | undefined {
  const part = score.parts[partIndex]
  if (!part?.recorder) {
    throw new RangeError(`Part ${partIndex} is not a recorder part`)
  }
  const clefs = new Set(part.staves.flatMap(clefsOf))
  const [from] = clefs
  if (clefs.size !== 1 || (from !== 'treble' && from !== 'treble8va')) {
    return undefined
  }
  const to = size === 'soprano' ? 'treble8va' : 'treble'
  const octaves = from === to ? 0 : size === 'soprano' ? 1 : -1
  return produce(score, (draft) => {
    const changed = draft.parts[partIndex]
    if (!changed?.recorder) return
    changed.recorder.size = size
    if (octaves === 0) return
    for (const staff of changed.staves) moveOctaves(staff, octaves, () => to)
  })
}

// The sound a part is played in: the one chosen for it, or else its
// instrument's own.
export function soundOf(part: Part): Sound | ImportedSound {
  return part.importedSound ?? part.sound ?? part.instrument
}

// Chooses the sound a part is played in. Its instrument's own is kept as
// no choice, so a part that goes back to it is as one that never chose.
export function setSound(
  score: Score,
  partIndex: number,
  sound: Sound | ImportedSound,
): Score {
  return produce(score, (draft) => {
    const part = draft.parts[partIndex]
    if (!part) throw new RangeError(`No part ${partIndex}`)
    delete part.sound
    delete part.importedSound
    if (typeof sound === 'object') part.importedSound = sound
    else if (sound !== part.instrument) part.sound = sound
  })
}
