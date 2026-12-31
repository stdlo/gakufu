// Putting octave lines on and taking them off.

import {
  cursorAt,
  type Cursor,
  durationTicks,
  eventAt,
  fewerLedgerLines,
  isEarlier,
  measureNumbers,
  octaveLineAt,
  octavesAboveWritten,
  partAt,
  settledTime,
  toggleOctaveLine,
  type OctaveLine,
  type OctaveLineKind,
  type Pitch,
  type Score,
  type StaffRef,
  type StaffStretch,
} from '@gakufu/core'
import { commit, here, refuse, selected, type Editor } from './editor.ts'
import type { Told } from './pointer.ts'

// The stretch of each staff that the selected notes take, from where the
// first of them starts to where the last ends, or with `withRests` that
// the selected notes and rests take. An octave line is for notes, so the
// rests at either end of a selection stay outside it.
function selectedStretches(
  editor: Editor,
  withRests = false,
): { ref: StaffRef; stretch: StaffStretch }[] {
  const { score } = editor
  const staves = Map.groupBy(
    selected(editor).filter(
      (ref) => withRests || eventAt(score, ref).notes.length > 0,
    ),
    ({ part, staff }) => `${part}:${staff}`,
  )
  return [...staves.values()].flatMap((refs) => {
    const times = refs.map((ref) => {
      const { tick } = cursorAt(score, ref)
      const end = tick + durationTicks(eventAt(score, ref).duration)
      return {
        from: { measure: ref.measure, tick },
        to: { measure: ref.measure, tick: end },
      }
    })
    const [first] = refs
    const [one] = times
    if (!first || !one) return []
    const stretch = times.reduce(
      (whole, { from, to }) => ({
        from: isEarlier(from, whole.from) ? from : whole.from,
        to: isEarlier(whole.to, to) ? to : whole.to,
      }),
      one,
    )
    return [{ ref: { part: first.part, staff: first.staff }, stretch }]
  })
}

const ONE_STAFF: Told = {
  keys: 'An octave line is for one staff. M selects one.',
  touch: 'An octave line is for one staff. “Whole measure” selects one.',
}

const NEEDS_A_NOTE = 'An octave line needs a note to go over.'

// Puts an octave line of a kind over the selected notes of a staff, in
// place of any other there, or takes it off notes that are already under
// one of that kind. One note under such a line takes the whole line off, as
// one under a slur or a pedal does. Rests alone get no line, and take the
// one of that kind they are under off themselves.
export function octaveLine(editor: Editor, kind: OctaveLineKind): Editor {
  const { score } = editor
  const overNotes = selectedStretches(editor)
  const hasNotes = overNotes.length > 0
  const [own, ...others] = hasNotes
    ? overNotes
    : selectedStretches(editor, true)
  if (!own) return refuse(editor, NEEDS_A_NOTE)
  if (others.length > 0) {
    return refuse(editor, ONE_STAFF)
  }
  const staff = partAt(score, own.ref.part).staves[own.ref.staff]
  const over = staff && octaveLineAt(staff, own.stretch.from)
  const under = over?.kind === kind ? over : undefined
  const isAlone = selected(editor).length === 1
  const end = staff ? settledTime(staff, own.stretch.to) : own.stretch.to
  if (!hasNotes && (!under || isEarlier(under.to, end))) {
    return refuse(editor, NEEDS_A_NOTE)
  }
  const stretch = isAlone && under ? under : own.stretch
  return commit(editor, toggleOctaveLine(score, own.ref, stretch, kind), {})
}

// Whether the selected notes are under an octave line of a kind.
export function isUnderOctaveLine(
  editor: Editor,
  kind: OctaveLineKind,
): boolean {
  const own = selectedStretches(editor)
  return (
    own.length > 0 &&
    own.every(({ ref, stretch }) => {
      const staff = partAt(editor.score, ref.part).staves[ref.staff]
      const over = staff && octaveLineAt(staff, stretch.from)
      return over?.kind === kind && !isEarlier(over.to, stretch.to)
    })
  )
}

// What a line is over, as the status line says it.
function saidOf(score: Score, { kind, from, to }: OctaveLine): string {
  const numbers = measureNumbers(score.measures)
  const first = numbers[from.measure]
  // A line that ends at a barline ends in the measure before it.
  const last = numbers[to.tick === 0 ? to.measure - 1 : to.measure]
  return first === last
    ? `${kind} in measure ${first}`
    : `${kind} from measure ${first} to ${last}`
}

// What is said of notes that need a line their clef does not take.
const UNSUITED: Record<OctaveLineKind, string> = {
  '8va': 'No 8va on a bass staff: try a treble clef.',
  '8vb': 'No 8vb on a treble staff: try a bass clef.',
  '15ma': 'No 15ma on a bass staff: try a treble clef.',
  '15mb': 'No 15mb on a treble staff: try a bass clef.',
}

function noneNeeded(where: string): Told {
  return {
    keys: `No notes ${where} need an octave line. “:8va” puts one.`,
    touch: `No notes ${where} need an octave line. “Octave lines” puts one.`,
  }
}

// Puts the notes that are written far outside their staff under octave
// lines: those of the selection, or with one note or none selected those of
// its whole staff, and in Measures those of every selected staff. Notes
// that need a line their clef does not take are left, and said.
export function fewerLedgers(editor: Editor): Editor {
  const chosen = selectedStretches(editor)
  const head = here(editor)
  const isWhole = editor.mode.name !== 'measures' && selected(editor).length < 2
  const staves: { ref: StaffRef; stretch?: StaffStretch }[] =
    isWhole && head ? [{ ref: { part: head.part, staff: head.staff } }] : chosen
  let { score } = editor
  const put: string[] = []
  const unsuited = new Set<string>()
  for (const { ref, stretch } of staves) {
    const fewer = fewerLedgerLines(score, ref, stretch)
    score = fewer.score
    put.push(...fewer.lines.map((line) => saidOf(score, line)))
    for (const kind of fewer.unsuited) unsuited.add(UNSUITED[kind])
  }
  if (put.length === 0) {
    return refuse(
      editor,
      unsuited.size > 0
        ? [...unsuited].join(' ')
        : noneNeeded(isWhole ? 'on this staff' : 'in the selection'),
    )
  }
  const said = [`Now under an octave line: ${put.join(', ')}.`, ...unsuited]
  return { ...commit(editor, score, {}), notice: said.join(' ') }
}

function octavesAt(score: Score, at: Cursor): number {
  const staff = partAt(score, at.part).staves[at.staff]
  return staff ? octavesAboveWritten(staff, at) : 0
}

// The pitch that sounds for a note written at a pitch where a cursor is:
// under an octave line, that is an octave or two from where it is written.
export function soundingAt(score: Score, at: Cursor, written: Pitch): Pitch {
  return { ...written, octave: written.octave + octavesAt(score, at) }
}

// The pitch at which a note that sounds where a cursor is is written there.
export function writtenPitchAt(
  score: Score,
  at: Cursor,
  sounding: Pitch,
): Pitch {
  return { ...sounding, octave: sounding.octave - octavesAt(score, at) }
}
