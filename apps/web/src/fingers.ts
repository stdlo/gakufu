// Fingers mode: a finger for each note in a row. A key puts its finger
// on the selected note and goes on to the next one that sounds, so a
// passage is fingered with one key a note, and a chord takes a key for
// each of its notes from the lowest before the next note is gone to.

import {
  eventAt,
  handSide,
  nextEvent,
  partAt,
  setFinger,
  setFingerSide,
  setPluck,
  staffMeasureAt,
  tiedChain,
  voicesIn,
  type EventRef,
  type Finger,
  type Instrument,
  type PluckingFinger,
  type Score,
  type Side,
} from '@gakufu/core'
import {
  commit,
  here,
  refuse,
  sameEvent,
  select,
  type Editor,
} from './editor.ts'

// What each instrument's notes take, said when a key is not one of them.
export const FINGERS_OF: Record<Instrument, string> = {
  piano: 'A piano finger is 1 to 5.',
  guitar: 'A guitar finger is 0 to 4, or p, i, m, or a.',
  recorder: 'A recorder part has no finger numbers.',
}

// Enters the mode on the selected note.
export function enterFingers(editor: Editor): Editor {
  const head = here(editor)
  const on = head ? select(editor, head) : editor
  return { ...on, mode: { name: 'fingers', otherSide: false } }
}

// Where the next finger goes: an event, and which of its notes counted
// from the lowest.
export type FingerPlace = { at: EventRef; note: number }

// The place the next key fingers. A note cut by a barline has its finger
// where it is struck, on its first piece.
export function fingerPlace(editor: Editor): FingerPlace | undefined {
  const { mode, selection, score } = editor
  if (mode.name !== 'fingers' || !selection) return undefined
  const at = tiedChain(score, selection.head)[0] ?? selection.head
  const { filling } = mode
  const note = filling && sameEvent(filling.at, at) ? filling.note : 0
  return { at, note }
}

const OTHER_SIDE: Record<Side, Side> = { above: 'below', below: 'above' }

// Whether the next number was asked onto the side that is not its hand's.
function isOtherSideAsked({ mode }: Editor): boolean {
  return mode.name === 'fingers' && mode.otherSide
}

// The side of the staff the next number of a piano's note is printed on:
// its hand's own, or the other one when that was asked for.
export function sideAt(editor: Editor, at: EventRef): Side {
  const { staff, voice } = at
  const voices = voicesIn(staffMeasureAt(editor.score, at))
  const own = handSide({ staff, voice, voices })
  return isOtherSideAsked(editor) ? OTHER_SIDE[own] : own
}

// The next event after a note that has notes of its own.
function nextSounding(score: Score, from: EventRef): EventRef | undefined {
  let ref = nextEvent(score, tiedChain(score, from).at(-1) ?? from)
  while (ref && eventAt(score, ref).notes.length === 0) {
    ref = nextEvent(score, ref)
  }
  return ref
}

// Changes the fingers at the place the next key is for, and goes on: to
// the chord's next note, or past its last to the next note that sounds.
function finger(
  editor: Editor,
  change: (score: Score, place: FingerPlace) => Score,
): Editor {
  const place = fingerPlace(editor)
  if (!place) return editor
  const count = eventAt(editor.score, place.at).notes.length
  if (count === 0) return refuse(editor, 'A rest has no finger.')
  const fingered = commit(editor, change(editor.score, place), {})
  if (place.note + 1 < count) {
    const filling = { at: place.at, note: place.note + 1 }
    return { ...fingered, mode: { name: 'fingers', filling, otherSide: false } }
  }
  const next = nextSounding(fingered.score, place.at)
  const gone = next ? select(fingered, next) : fingered
  return { ...gone, mode: { name: 'fingers', otherSide: false } }
}

// Puts a finger on the note. A piano's number stands on its hand's side
// of the staff, or on the other one when that was asked for.
export function typeFinger(editor: Editor, number: Finger): Editor {
  return finger(editor, (score, { at, note }) => {
    const numbered = setFinger(score, at, note, number)
    if (partAt(score, at.part).instrument !== 'piano') return numbered
    const side = isOtherSideAsked(editor) ? sideAt(editor, at) : undefined
    return setFingerSide(numbered, at, note, side)
  })
}

// Says which finger plucks the note.
export function typePluck(editor: Editor, pluck: PluckingFinger): Editor {
  return finger(editor, (score, { at, note }) =>
    setPluck(score, at, note, pluck),
  )
}

function unfinger(score: Score, { at, note }: FingerPlace): Score {
  return setPluck(setFinger(score, at, note, undefined), at, note, undefined)
}

// Leaves the note with no finger, and goes on as a finger does.
export function skipFinger(editor: Editor): Editor {
  return finger(editor, unfinger)
}

// Puts the next number on the side of the staff that is not its hand's,
// for a hand that crosses to the other staff; asked again, on its own.
export function toggleOtherSide(editor: Editor): Editor {
  const { mode } = editor
  if (mode.name !== 'fingers') return editor
  return { ...editor, mode: { ...mode, otherSide: !mode.otherSide } }
}

// Takes the fingers off the selected note, every one of a chord's, and
// stays on it. The note itself is never touched.
export function removeFingers(editor: Editor): Editor {
  const place = fingerPlace(editor)
  if (!place) return editor
  const { notes } = eventAt(editor.score, place.at)
  const bare = notes.reduce(
    (score, _, note) => unfinger(score, { at: place.at, note }),
    editor.score,
  )
  return {
    ...commit(editor, bare, {}),
    mode: { name: 'fingers', otherSide: false },
  }
}

// What the status line says of the mode: on a piano the hand the staff is
// played with and the side its numbers go on, on a guitar which keys are
// which hand's, and in a chord which of its notes is next.
export function fingersDetail(editor: Editor): string {
  const place = fingerPlace(editor)
  if (!place) return ''
  const { instrument } = partAt(editor.score, place.at.part)
  if (instrument === 'recorder') return 'a recorder part takes none'
  const count = eventAt(editor.score, place.at).notes.length
  const chord = count > 1 ? ` · note ${place.note + 1} of ${count}` : ''
  if (instrument === 'guitar') return `0 to 4 left · p i m a right${chord}`
  const hand = place.at.staff === 0 ? 'right hand' : 'left hand'
  return `${hand}, ${sideAt(editor, place.at)}${chord}`
}
