// Changes to what is already written: pitch, transposing, articulations,
// slurs, deleting, and adding and removing measures.

import {
  alterNotes,
  cursorAt,
  deleteEvents,
  deleteMeasures,
  durationTicks,
  eventAt,
  eventAtCursor,
  fewerLedgerLines,
  fingersOf,
  insertMeasures,
  intervalForSemitones,
  isEarlier,
  measureMetaAt,
  measureNumbers,
  nextEvent,
  octaveLineAt,
  partAt,
  PLUCKING_FINGERS,
  previousEvent,
  setFinger,
  setPluck,
  shiftSteps,
  slurOver,
  tiedChain,
  settledTime,
  toggleArticulation,
  toggleFermata,
  toggleHairpin,
  toggleOctaveLine,
  togglePedal,
  toggleSlur,
  transposeEvents,
  transposeScoreBy,
  type Articulation,
  type EventRef,
  type Finger,
  type Hairpin,
  type Instrument,
  type Interval,
  type OctaveLine,
  type OctaveLineKind,
  type PluckingFinger,
  type Score,
  type Stretch,
  type StaffRef,
  type StaffStretch,
} from '@gakufu/core'
import {
  apply,
  commit,
  EVENT_PLACE,
  firstEvent,
  hasEvent,
  here,
  lastEventOf,
  refuse,
  selected,
  selectedSpan,
  single,
  type Editor,
} from './editor.ts'
import { FINGERS_OF } from './fingers.ts'
import { removeRests } from './restChanges.ts'
import { atCursor } from './selection.ts'

const OCTAVE: Interval = { steps: 7, semitones: 12 }

export function editSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  return editEvents(editor, selected(editor), edit)
}

function editEvents(
  editor: Editor,
  refs: EventRef[],
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  if (refs.length === 0) return editor
  const score = edit(editor.score, refs)
  const head = editor.selection?.head
  const lastPitch = head ? eventAt(score, head).notes.at(-1) : undefined
  return commit(editor, score, {
    lastPitch: lastPitch ?? editor.lastPitch,
  })
}

// Each of these events once, in the order they are first named.
function distinct(refs: EventRef[]): EventRef[] {
  const seen = new Set<string>()
  return refs.filter((ref) => {
    const key = EVENT_PLACE.map((field) => ref[field]).join(':')
    return !seen.has(key) && seen.add(key)
  })
}

// The selected events a voice at a time, each voice's in their order.
export function selectedByVoice(editor: Editor): EventRef[][] {
  const voices = Map.groupBy(
    selected(editor),
    ({ part, staff, voice }) => `${part}:${staff}:${voice}`,
  )
  return [...voices.values()]
}

// Changes the pitch of the selected notes, and of the pieces each is
// tied into, so a note cut by a barline moves whole.
function repitchSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  return editSelected(editor, (score, refs) =>
    edit(score, distinct(refs.flatMap((ref) => tiedChain(score, ref)))),
  )
}

export function pitchSteps(editor: Editor, steps: number): Editor {
  return repitchSelected(editor, (score, refs) =>
    shiftSteps(score, refs, steps),
  )
}

export function pitchOctave(editor: Editor, by: 1 | -1): Editor {
  const interval = {
    steps: OCTAVE.steps * by,
    semitones: OCTAVE.semitones * by,
  }
  return repitchSelected(editor, (score, refs) =>
    transposeEvents(score, refs, interval),
  )
}

// Sharpens or flattens the selected notes by a semitone, keeping each on
// its staff line.
export function pitchAlter(editor: Editor, by: 1 | -1): Editor {
  return repitchSelected(editor, (score, refs) => alterNotes(score, refs, by))
}

// Moves the selection by semitones when it covers more than one event or
// is of whole measures, and otherwise the whole score, key signatures
// included.
export function transpose(editor: Editor, semitones: number): Editor {
  const refs = selected(editor)
  if (refs.length <= 1 && editor.mode.name !== 'measures') {
    return commit(editor, transposeScoreBy(editor.score, semitones), {})
  }
  const key = measureMetaAt(editor.score, refs[0]?.measure ?? 0).key
  const interval = intervalForSemitones(semitones, key)
  return commit(editor, transposeEvents(editor.score, refs, interval), {})
}

export function articulate(editor: Editor, articulation: Articulation): Editor {
  return editSelected(editor, (score, refs) =>
    toggleArticulation(score, refs, articulation),
  )
}

// Puts a fermata on the selected notes and rests, or takes it off when
// all of them have one. A note cut by a barline is held at its end, so its
// last piece has the fermata, whichever of them are selected.
export function hold(editor: Editor): Editor {
  return editSelected(editor, (score, refs) =>
    toggleFermata(
      score,
      distinct(refs.map((ref) => tiedChain(score, ref).at(-1) ?? ref)),
    ),
  )
}

type Fingers = { finger?: Finger; pluck?: PluckingFinger }

// What is typed for one note: a finger's number, on a guitar a plucking
// finger's letter or both together, and a dash for neither. Undefined for
// anything the instrument has not.
function fingersTyped(
  typed: string,
  instrument: Instrument,
): Fingers | undefined {
  if (typed === '-') return {}
  const read = /^(\d)?([a-z])?$/.exec(typed)
  if (!read) return undefined
  const [, number, letter] = read
  const finger = fingersOf(instrument).find((one) => String(one) === number)
  const pluck =
    instrument === 'guitar'
      ? PLUCKING_FINGERS.find((one) => one === letter)
      : undefined
  const isKnown =
    (number === undefined || finger !== undefined) &&
    (letter === undefined || pluck !== undefined)
  if (!isKnown) return undefined
  return {
    ...(finger !== undefined && { finger }),
    ...(pluck !== undefined && { pluck }),
  }
}

// Says anew which fingers play the selected note: of a chord, one answer
// for each note from the lowest up, with spaces between. A note with no
// answer is left with none, so an empty answer clears them all. A note cut
// by a barline has its fingers where it is struck, on its first piece.
export function finger(editor: Editor, answer: string): Editor {
  if (editor.mode.name === 'measures') {
    return refuse(editor, 'Fingers go on one note: select it in Normal.')
  }
  const selectedHead = editor.selection?.head
  if (!selectedHead) return editor
  const head = tiedChain(editor.score, selectedHead)[0] ?? selectedHead
  const { instrument } = partAt(editor.score, head.part)
  if (instrument === 'recorder') return refuse(editor, FINGERS_OF.recorder)
  const { notes } = eventAt(editor.score, head)
  if (notes.length === 0) return refuse(editor, 'A rest has no finger.')
  const typed = answer
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
  if (typed.length > notes.length) {
    return refuse(editor, 'There are more fingers than notes here.')
  }
  const fingers = typed.map((one) => fingersTyped(one, instrument))
  if (fingers.includes(undefined)) return refuse(editor, FINGERS_OF[instrument])
  return apply(editor, (score) =>
    notes.reduce((fingered, _, note) => {
      const { finger: number, pluck } = fingers[note] ?? {}
      const numbered = setFinger(fingered, head, note, number)
      return instrument === 'guitar'
        ? setPluck(numbered, head, note, pluck)
        : numbered
    }, score),
  )
}

function isAlone(refs: EventRef[]): boolean {
  return refs.length === 1
}

// Slurs the selection from its first note to its last, in place of any slur
// it would run into, and takes that slur off when it is there already. A
// single note under a slur loses it, and any other is slurred to the note
// after it. Selected measures get a slur in each voice that has more than
// one note there, and none that leaves them.
export function slur(editor: Editor): Editor {
  const voices = selectedByVoice(editor)
  const hasNotes = (ref: EventRef) =>
    eventAt(editor.score, ref).notes.length > 0
  if (editor.mode.name === 'measures' && voices.every(isAlone)) {
    return refuse(editor, 'A slur here needs two notes in one voice.')
  }
  const [only] = voices
  const first = only?.[0]
  if (only && first && isAlone(only)) {
    const over = slurOver(editor.score, first)
    if (over) {
      return commit(editor, toggleSlur(editor.score, over.from, over.to), {})
    }
    if (!hasNotes(first)) return refuse(editor, 'A rest has no slur.')
    const next = nextEvent(editor.score, first)
    return next && hasNotes(next)
      ? commit(editor, toggleSlur(editor.score, first, next), {})
      : refuse(editor, 'A slur needs a note after this one.')
  }
  // A slur starts and ends on a note, whatever rests are selected round it.
  const score = voices.reduce((slurred, refs) => {
    const from = refs.find(hasNotes)
    const to = refs.findLast(hasNotes)
    return from && to && from !== to ? toggleSlur(slurred, from, to) : slurred
  }, editor.score)
  return score === editor.score
    ? refuse(editor, 'A slur here needs two notes in one voice.')
    : commit(editor, score, {})
}

// Puts a hairpin of this kind along the selected notes, or removes the one
// that is there. Selected measures get one for all their voices: on both
// staves of a piano it is the upper one's, which stands between the two.
export function swell(editor: Editor, hairpin: Hairpin): Editor {
  const { score } = editor
  const [own, ...others] = stretches(selectedByVoice(editor))
  if (!own) return editor
  const toggled = toggleHairpin(score, own.from, own.to, hairpin, others)
  const isPutOn = eventAt(toggled, own.from).hairpinStart === hairpin
  const hasNotes = selected(editor).some(
    (ref) => eventAt(score, ref).notes.length > 0,
  )
  return isPutOn && !hasNotes
    ? refuse(editor, 'A hairpin needs a note to go with.')
    : commit(editor, toggled, {})
}

// Puts the pedal down from the first selected note to the end of the last, or
// removes the pedal that is there. A piano has one, under its lower staff, so
// selected measures of both staves have it on that one.
export function pedal(editor: Editor): Editor {
  const voices = stretches(selectedByVoice(editor))
  const lowest = Math.max(...voices.map(({ from }) => from.staff))
  const own = voices.find(({ from }) => from.staff === lowest)
  return own
    ? commit(editor, togglePedal(editor.score, own.from, own.to), {})
    : editor
}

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
    return refuse(
      editor,
      'Select the measures of one staff with M, or use “Fewer ledger ' +
        'lines here”: an octave line is for one staff.',
    )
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
  '8va':
    'High notes on a bass staff got no line: an 8va is for a treble ' +
    'staff, and a clef change or the other staff suits them.',
  '8vb':
    'Low notes on a treble staff got no line: an 8vb is for a bass staff, ' +
    'and a clef change or the other staff suits them.',
  '15ma':
    'High notes on a bass staff got no line: a 15ma is for a treble ' +
    'staff, and a clef change or the other staff suits them.',
  '15mb':
    'Low notes on a treble staff got no line: a 15mb is for a bass staff, ' +
    'and a clef change or the other staff suits them.',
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
      [...unsuited].join(' ') ||
        `No run of notes ${isWhole ? 'on this staff' : 'in the selection'} ` +
          'is written more than three ledger lines from its staff. To put ' +
          'a line anyway, select the notes and type “:8va” or “:8vb”.',
    )
  }
  const said = [`Now under an octave line: ${put.join(', ')}.`, ...unsuited]
  return { ...commit(editor, score, {}), notice: said.join(' ') }
}

function stretches(voices: EventRef[][]): Stretch[] {
  return voices.flatMap((refs) => {
    const from = refs[0]
    const to = refs.at(-1)
    return from && to ? [{ from, to }] : []
  })
}

// Turns the selected notes into rests, or deletes the rests when rests are
// all that is selected. Where that left the selection on a note, the note is
// kept until it is selected. In Notes mode it takes back the event before the
// cursor instead, and the cursor returns to it.
export function remove(editor: Editor): Editor {
  if (editor.mode.name === 'notes') {
    const at = eventAtCursor(editor.score, editor.cursor)
    const before = at
      ? previousEvent(editor.score, at)
      : lastEventOf(editor.score, editor.cursor)
    if (!before) return editor
    const { cursor, selection } = atCursor(editor, before)
    return commit(editor, deleteEvents(editor.score, [before]), {
      cursor,
      selection,
    })
  }
  const refs = selected(editor)
  const areRests =
    refs.length > 0 &&
    refs.every((ref) => eventAt(editor.score, ref).notes.length === 0)
  if (areRests) return removeRests(editor, refs)
  return editor.selection?.landed
    ? refuse(
        editor,
        'The rest is gone already. To delete this note, click it, or go ' +
          'off it and back.',
      )
    : editSelected(editor, deleteEvents)
}

// Adds an empty measure before the selected ones, or after them. What was
// selected still is.
export function addMeasure(editor: Editor, where: 'before' | 'after'): Editor {
  const { first, last } = selectedSpan(editor)
  const { score, selection } = editor
  if (where === 'after') {
    return commit(editor, insertMeasures(score, last + 1, 1), {})
  }
  const moved = (ref: EventRef) => ({ ...ref, measure: ref.measure + 1 })
  return commit(editor, insertMeasures(score, first, 1), {
    selection: selection && {
      anchor: moved(selection.anchor),
      head: moved(selection.head),
    },
  })
}

// Removes the measures the selection touches.
export function removeMeasures(editor: Editor): Editor {
  const refs = selected(editor)
  const first = refs[0]
  if (!first) return editor
  const last = Math.max(...refs.map(({ measure }) => measure))
  const score = deleteMeasures(
    editor.score,
    first.measure,
    last - first.measure + 1,
  )
  const { part, staff } = first
  const measure = Math.min(first.measure, score.measures.length - 1)
  const head = { part, staff, measure, voice: 0, event: 0 }
  return commit(editor, score, {
    selection: single(hasEvent(score, head) ? head : firstEvent(score)),
    cursor: { part, staff, measure, voice: 0, tick: 0 },
  })
}
