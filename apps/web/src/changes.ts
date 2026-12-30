// Changes to what is already written: pitch, transposing, articulations,
// slurs, deleting, and adding and removing measures.

import {
  alterNotes,
  deleteEvents,
  deleteMeasures,
  eventAt,
  eventAtCursor,
  fingersOf,
  insertMeasures,
  intervalForSemitones,
  isRest,
  measureMetaAt,
  nextEvent,
  partAt,
  PLUCKING_FINGERS,
  previousEvent,
  setFinger,
  setPluck,
  shiftSteps,
  slurOver,
  stepInKey,
  tiedChain,
  toggleArticulation,
  toggleFermata,
  toggleHairpin,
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
  type PluckingFinger,
  type Score,
  type Stretch,
} from '@gakufu/core'
import {
  apply,
  commit,
  EVENT_PLACE,
  firstEvent,
  hasEvent,
  lastEventOf,
  pickedNote,
  refuse,
  sameEvent,
  selected,
  selectedSpan,
  single,
  type Editor,
} from './editor.ts'
import { stackedOn } from './entry.ts'
import { FINGERS_OF, noFinger } from './fingers.ts'
import { removeRests } from './restChanges.ts'
import {
  octavePicked,
  pastRange,
  alterPicked,
  NOTE_GONE,
  NOTE_GONE_IN_NOTES,
  removePicked,
  stepPicked,
} from './chordNotes.ts'
import { atCursor } from './selection.ts'
import type { Told } from './pointer.ts'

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
export function distinct(refs: EventRef[]): EventRef[] {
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
// tied into, so a note cut by a barline moves whole. None goes past the
// range of the instrument.
function repitchSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  const { score } = editor
  const refs = distinct(
    selected(editor).flatMap((ref) => tiedChain(score, ref)),
  )
  const [first] = refs
  if (!first) return editor
  if (refs.every((ref) => eventAt(score, ref).notes.length === 0)) {
    const isSlash = refs.some((ref) => eventAt(score, ref).slash)
    return refuse(
      editor,
      `A ${isSlash ? 'slash' : 'rest'} has no pitch to change.`,
    )
  }
  const moved = edit(score, refs)
  const notes = refs.flatMap((ref) => eventAt(moved, ref).notes)
  const past = pastRange(partAt(score, first.part), notes)
  return past ? refuse(editor, past) : editEvents(editor, refs, () => moved)
}

// As many of these steps as the selected notes can all go before one is past
// the instrument's range, or the first of them where none can, which is
// refused.
function fittingSteps(editor: Editor, steps: number): number {
  const { score } = editor
  const refs = selected(editor)
  const [first] = refs
  if (!first) return steps
  const part = partAt(score, first.part)
  const notes = refs.flatMap((ref) => {
    const { key } = measureMetaAt(score, ref.measure)
    return eventAt(score, ref).notes.map((note) => ({ note, key }))
  })
  const fits = (by: number) =>
    !pastRange(
      part,
      notes.map(({ note, key }) => stepInKey(note, by, key)),
    )
  const direction = Math.sign(steps)
  let left = Math.abs(steps)
  while (left > 1 && !fits(left * direction)) left -= 1
  return left * direction
}

// Moves the selected notes up or down the staff, as far as the instrument
// goes.
export function pitchSteps(editor: Editor, steps: number): Editor {
  const one = pickedNote(editor)
  if (one) return stepPicked(editor, one, steps)
  const fitting = fittingSteps(editor, steps)
  return repitchSelected(editor, (score, refs) =>
    shiftSteps(score, refs, fitting),
  )
}

export function pitchOctave(editor: Editor, by: 1 | -1): Editor {
  const interval = {
    steps: OCTAVE.steps * by,
    semitones: OCTAVE.semitones * by,
  }
  const one = pickedNote(editor)
  if (one) return octavePicked(editor, one, by)
  return repitchSelected(editor, (score, refs) =>
    transposeEvents(score, refs, interval),
  )
}

// Sharpens or flattens the selected notes by a semitone, keeping each on
// its staff line.
export function pitchAlter(editor: Editor, by: 1 | -1): Editor {
  const one = pickedNote(editor)
  if (one) return alterPicked(editor, one, by)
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
// by a barline has its fingers where it is struck, on its first piece. With
// one note of a chord picked, the answer is that note's alone.
export function finger(editor: Editor, answer: string): Editor {
  if (editor.mode.name === 'measures') {
    return refuse(editor, {
      keys: 'Fingers go on one note: select it in Normal.',
      touch: 'Fingers go on one note: tap its head.',
    })
  }
  const selectedHead = editor.selection?.head
  if (!selectedHead) return editor
  const head = tiedChain(editor.score, selectedHead)[0] ?? selectedHead
  const { instrument } = partAt(editor.score, head.part)
  if (instrument === 'recorder') return refuse(editor, FINGERS_OF.recorder)
  const event = eventAt(editor.score, head)
  const { notes } = event
  if (notes.length === 0) return refuse(editor, noFinger(event))
  const typed = answer
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
  const picked = pickedNote(editor)
  const places = picked ? [picked.place] : [...notes.keys()]
  if (typed.length > places.length) {
    return refuse(editor, 'There are more fingers than notes here.')
  }
  const fingers = typed.map((one) => fingersTyped(one, instrument))
  if (fingers.includes(undefined)) return refuse(editor, FINGERS_OF[instrument])
  return apply(editor, (score) =>
    places.reduce((fingered, note, index) => {
      const { finger: number, pluck } = fingers[index] ?? {}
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
  const isPlayed = (ref: EventRef) => !isRest(eventAt(editor.score, ref))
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
    if (!isPlayed(first)) return refuse(editor, 'A rest has no slur.')
    const next = nextEvent(editor.score, first)
    return next && isPlayed(next)
      ? commit(editor, toggleSlur(editor.score, first, next), {})
      : refuse(editor, 'A slur needs a note after this one.')
  }
  // A slur starts and ends on a note, whatever rests are selected round it.
  const score = voices.reduce((slurred, refs) => {
    const from = refs.find(isPlayed)
    const to = refs.findLast(isPlayed)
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
  const isPlayed = selected(editor).some((ref) => !isRest(eventAt(score, ref)))
  return isPutOn && !isPlayed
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

const REST_GONE: Told = {
  keys: 'Already gone. Click the note, or go off it and back.',
  touch: 'Already gone. Tap the note, or go off it and back.',
}

// Turns the selected notes into rests, or deletes the rests when rests are
// all that is selected. With one note of a chord picked, only it goes. Where
// that left the selection on a note, the note is kept until it is selected.
// In Notes mode, with none picked, it takes back the event before the cursor instead, and the
// cursor returns to it, or while stacking on the event the cursor is on, that
// one.
export function remove(editor: Editor): Editor {
  const one = pickedNote(editor)
  if (one) return removePicked(editor, one)
  const landed = editor.selection?.landed
  if (editor.mode.name === 'notes') {
    if (landed === 'note') return refuse(editor, NOTE_GONE_IN_NOTES)
    const at = eventAtCursor(editor.score, editor.cursor)
    const onto = stackedOn(editor)
    const before = at
      ? previousEvent(editor.score, at)
      : lastEventOf(editor.score, editor.cursor)
    const taken = at && onto && sameEvent(at, onto) ? at : before
    if (!taken) return editor
    const { cursor, selection } = atCursor(editor, taken)
    return commit(editor, deleteEvents(editor.score, [taken]), {
      cursor,
      selection,
    })
  }
  const refs = selected(editor)
  const areRests =
    refs.length > 0 && refs.every((ref) => isRest(eventAt(editor.score, ref)))
  if (areRests) return removeRests(editor, refs)
  if (landed) return refuse(editor, landed === 'rest' ? REST_GONE : NOTE_GONE)
  return editSelected(editor, deleteEvents)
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
      picked: selection.picked,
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
