// Changes to what is already written: pitch, transposing, articulations,
// slurs, deleting, copying, and adding and removing measures.

import {
  alterNotes,
  deleteEvents,
  deleteMeasures,
  eventAt,
  eventAtCursor,
  fingersOf,
  insertMeasures,
  intervalForSemitones,
  measureMetaAt,
  nextEvent,
  partAt,
  PLUCKING_FINGERS,
  previousEvent,
  restsFor,
  setFinger,
  setInstrument,
  setPluck,
  setRecorderSize,
  setRecorderSystem,
  shiftSteps,
  slurOver,
  staffMeasureAt,
  tiedChain,
  toggleArticulation,
  toggleFermata,
  toggleHairpin,
  togglePedal,
  toggleSlur,
  transposeEvents,
  transposeScoreBy,
  unprinted,
  voiceAt,
  voiceTicks,
  type Articulation,
  type Event,
  type EventRef,
  type Finger,
  type Instrument,
  type Interval,
  type MeasureRef,
  type Part,
  type PluckingFinger,
  type Hairpin,
  type Stretch,
  type Score,
} from '@gakufu/core'
import {
  apply,
  commit,
  display,
  EVENT_PLACE,
  firstEvent,
  hasEvent,
  lastEventOf,
  refuse,
  selected,
  selectedMeasures,
  selectedSpan,
  single,
  type CopiedLine,
  type Editor,
  partAtSelection,
} from './editor.ts'
import { atCursor } from './selection.ts'
import { FINGERS_OF } from './fingers.ts'
import { INSTRUMENT_REFUSALS, rangeNotice } from './instrument.ts'
import { removeRests } from './restChanges.ts'

const OCTAVE: Interval = { steps: 7, semitones: 12 }

function editSelected(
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
function selectedByVoice(editor: Editor): EventRef[][] {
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

// A voice of these measures of a staff as copying takes it: whole, with
// unprinted time from where it ends to the barline, so that what follows is
// pasted on its own beat.
function copiedVoice(
  score: Score,
  measures: MeasureRef[],
  voice: number,
): Event[] {
  return measures.flatMap((ref) => {
    const { voices } = staffMeasureAt(score, ref)
    const events = voices[voice]?.events ?? []
    return [...events, ...restsAfter(score, ref, voiceTicks({ events }))]
  })
}

// Unprinted time from where a voice of a measure ends to where the longest
// of its staff does.
function restsAfter(score: Score, ref: MeasureRef, end: number): Event[] {
  const { time } = measureMetaAt(score, ref.measure)
  const { voices } = staffMeasureAt(score, ref)
  const length = Math.max(...voices.map(voiceTicks)) - end
  return restsFor(end, Math.max(0, length), time).map(unprinted)
}

// The events of a voice from one to another as copying takes them: every
// measure but the last to its barline.
function copiedRun(score: Score, from: EventRef, to: EventRef): Event[] {
  const measures = Array.from(
    { length: to.measure - from.measure + 1 },
    (_, index) => ({ ...from, measure: from.measure + index }),
  )
  const before = measures.slice(0, -1)
  const all = [
    ...copiedVoice(score, before, from.voice),
    ...voiceAt(score, to).events.slice(0, to.event + 1),
  ]
  return all.slice(from.event)
}

// What copying takes: the selected run, or of whole measures every voice
// of every selected staff.
function copiedLines(editor: Editor): CopiedLine[] {
  const { score, mode } = editor
  const refs = selected(editor)
  if (mode.name !== 'measures') {
    const [first] = refs
    const last = refs.at(-1)
    if (!first || !last) return []
    const { staff, voice } = first
    return [{ staff, voice, events: copiedRun(score, first, last) }]
  }
  const staves = Map.groupBy(selectedMeasures(editor), ({ staff }) => staff)
  return selectedByVoice(editor).flatMap(([first]) => {
    if (!first) return []
    const { staff, voice } = first
    const measures = staves.get(staff) ?? []
    return [{ staff, voice, events: copiedVoice(score, measures, voice) }]
  })
}

export function copy(editor: Editor): Editor {
  return {
    ...editor,
    clipboard: copiedLines(editor),
    copiedFrom: partAt(editor.score, partAtSelection(editor)).instrument,
  }
}

// Copies, and turns what was copied into rests. While viewing it only
// copies.
export function cut(editor: Editor): Editor {
  const copied = copy(editor)
  return editor.mode.name === 'view'
    ? copied
    : editSelected(copied, deleteEvents)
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

type RecorderOf = NonNullable<Part['recorder']>

// Changes the instrument the part at the selection is written for.
export function changeInstrument(
  editor: Editor,
  instrument: Instrument,
): Editor {
  const part = partAtSelection(editor)
  const score = setInstrument(editor.score, part, instrument)
  if (typeof score === 'string') {
    return refuse(editor, INSTRUMENT_REFUSALS[score])
  }
  const changed = score.parts[part]
  if (score === editor.score || !changed) return editor
  // A piano part made a one-staff part has lost the staff the cursor and
  // the selection may have been on: both go to the staff that is left,
  // at the same measure.
  const { cursor, selection } = editor
  const head = selection?.head
  const outOfRange = rangeNotice(changed)
  const lostStaff = (staff: number) => changed.staves[staff] === undefined
  const upper = { staff: 0, voice: 0 }
  return {
    ...commit(editor, score, {
      cursor: lostStaff(cursor.staff)
        ? { ...cursor, ...upper, tick: 0 }
        : cursor,
      selection:
        head && lostStaff(head.staff)
          ? single({ ...head, ...upper, event: 0 })
          : selection,
    }),
    ...movedOctave,
    notice: outOfRange && `Now a ${instrument} part. ${outOfRange}`,
  }
}

// The notes have moved an octave: the one typed last no longer says
// where the next goes, and copied notes would be pasted an octave off.
const movedOctave = {
  lastPitch: undefined,
  clipboard: [],
  copiedFrom: undefined,
}

const NOT_A_RECORDER = 'This part is not a recorder part.'

// Changes which recorder the part at the selection is for.
export function changeRecorderSize(
  editor: Editor,
  size: RecorderOf['size'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  const score = setRecorderSize(editor.score, part, size)
  if (!score) return refuse(editor, INSTRUMENT_REFUSALS['clef changes'])
  return { ...commit(editor, score, {}), ...movedOctave }
}

// Changes how the part at the selection is fingered, which is how its
// score is shown and no edit of the music.
export function showRecorderSystem(
  editor: Editor,
  system: RecorderOf['system'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  return display(editor, (score) => setRecorderSystem(score, part, system))
}
