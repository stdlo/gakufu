// Fingers mode: a finger for each note in a row. A key puts its finger
// on the selected note and goes on to the next one that sounds, so a
// passage is fingered with one key a note, and a chord takes a key for
// each of its notes from the lowest before the next note is gone to.

import {
  eventAt,
  handOf,
  handSide,
  nextEvent,
  partAt,
  setFinger,
  setFingerSide,
  setPluck,
  staffMeasureAt,
  tiedChain,
  voicesIn,
  type Event,
  type EventRef,
  type Finger,
  type Hand,
  type Instrument,
  type PluckingFinger,
  type Score,
  type Side,
} from '@gakufu/core'
import {
  byApp,
  commit,
  onHead,
  refuse,
  withSelection,
  type Editor,
} from './editor.ts'
import { select } from './selection.ts'
import { keyInWords } from './keyNames.ts'
import type { Told } from './pointer.ts'

// What each instrument's notes take, said when a key is not one of them.
export const FINGERS_OF: Record<Instrument, string> = {
  piano: 'A piano finger is 1 to 5.',
  guitar: 'A guitar finger is 0 to 4, or p, i, m, or a.',
  recorder: 'A recorder part has no finger numbers.',
}

// Enters the mode on the selected note.
export function enterFingers(editor: Editor): Editor {
  const on = withSelection(editor)
  return {
    ...on,
    selection: on.selection && onHead(on.selection),
    mode: { name: 'fingers', otherSide: false },
  }
}

const LAST_IS_DONE: Told = {
  keys: `Last note done. ${keyInWords('Backspace')} removes its fingers.`,
  touch: 'Last note done. “Remove fingers” in “+” takes its off.',
}

// Where the next finger goes: an event, and which of its notes counted
// from the lowest.
export type FingerPlace = { at: EventRef; note: number }

// The selected event a finger goes on. A note cut by a barline has its
// finger where it is struck, on its first piece.
function fingeredEvent(editor: Editor): EventRef | undefined {
  const { mode, selection, score } = editor
  if (mode.name !== 'fingers' || !selection) return undefined
  return tiedChain(score, selection.head)[0] ?? selection.head
}

// The place the next key fingers: none after the last note of the staff.
export function fingerPlace(editor: Editor): FingerPlace | undefined {
  const at = fingeredEvent(editor)
  if (!at) return undefined
  const { note = 0 } = editor.selection ?? {}
  const count = eventAt(editor.score, at).notes.length
  return note === 0 || note < count ? { at, note } : undefined
}

const OTHER_SIDE: Record<Side, Side> = { above: 'below', below: 'above' }

// Whether the next number was asked onto the side that is not its hand's.
function isOtherSideAsked({ mode }: Editor): boolean {
  return mode.name === 'fingers' && mode.otherSide
}

function handAt({ score }: Editor, { part, staff }: EventRef): Hand {
  return handOf(partAt(score, part), staff)
}

// The side of the staff the numbers of a piano's note are printed on unless
// they say otherwise.
function ownSide(editor: Editor, at: EventRef): Side {
  const voices = voicesIn(staffMeasureAt(editor.score, at))
  return handSide({ hand: handAt(editor, at), voice: at.voice, voices })
}

// The side of the staff the next number of a piano's note is printed on:
// its hand's own, or the other one when that was asked for.
export function sideAt(editor: Editor, at: EventRef): Side {
  const own = ownSide(editor, at)
  return isOtherSideAsked(editor) ? OTHER_SIDE[own] : own
}

// How many numbers of a chord stand between it and where the next one goes,
// as the page has them. Over the staff they are stacked upward from the
// lowest note's. Under it the lowest note's is the furthest out, and a new
// number is shown past those that will make room for it.
export function numbersNearer(
  editor: Editor,
  { at, note }: FingerPlace,
): number {
  const own = ownSide(editor, at)
  const side = sideAt(editor, at)
  const { notes } = eventAt(editor.score, at)
  const numbered = notes
    .map((one, index) => ({ ...one, index }))
    .filter(
      ({ finger, fingerSide, index }) =>
        finger !== undefined && index !== note && (fingerSide ?? own) === side,
    )
  if (side === 'above') {
    return numbered.filter(({ index }) => index < note).length
  }
  return notes[note]?.finger === undefined
    ? numbered.length
    : numbered.filter(({ index }) => index > note).length
}

// The next event after a note that has notes of its own.
function nextSounding(score: Score, from: EventRef): EventRef | undefined {
  let ref = nextEvent(score, tiedChain(score, from).at(-1) ?? from)
  while (ref && eventAt(score, ref).notes.length === 0) {
    ref = nextEvent(score, ref)
  }
  return ref
}

// Why an event with no note takes no finger.
export function noFinger({ slash }: Event): string {
  return `A ${slash ? 'slash' : 'rest'} has no finger.`
}

// Changes the fingers at the place the next key is for, and goes on: to
// the chord's next note, or past its last to the next note that sounds.
// After the last note of the staff the selection stays, with no place for
// a finger, so that a key too many writes over nothing.
function finger(
  editor: Editor,
  change: (score: Score, place: FingerPlace) => Score,
): Editor {
  const { selection } = editor
  if (!selection) return editor
  const place = fingerPlace(editor)
  if (!place) return refuse(editor, LAST_IS_DONE)
  const event = eventAt(editor.score, place.at)
  const count = event.notes.length
  if (count === 0) return refuse(editor, noFinger(event))
  const fingered: Editor = {
    ...commit(editor, change(editor.score, place), {}),
    mode: { name: 'fingers', otherSide: false },
  }
  const note = place.note + 1
  const next = note < count ? undefined : nextSounding(editor.score, place.at)
  if (next) return byApp(select(fingered, next))
  return {
    ...fingered,
    selection: { ...onHead(selection), note },
    notice: note < count ? undefined : 'That was the last note to finger here.',
  }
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
  const at = fingeredEvent(editor)
  if (!at) return editor
  const { notes } = eventAt(editor.score, at)
  const bare = notes.reduce(
    (score, _, note) => unfinger(score, { at, note }),
    editor.score,
  )
  return {
    ...commit(editor, bare, {
      selection: editor.selection && onHead(editor.selection),
    }),
    mode: { name: 'fingers', otherSide: false },
  }
}

// What the status line says of the mode: on a piano the hand the staff is
// played with and the side its numbers go on, on a guitar which keys are
// which hand's, in a chord which of its notes is next, and that the last
// note of the staff is done.
export function fingersDetail(editor: Editor): string {
  const at = fingeredEvent(editor)
  if (!at) return ''
  const { instrument } = partAt(editor.score, at.part)
  if (instrument === 'recorder') return 'a recorder part takes none'
  const place = fingerPlace(editor)
  if (!place) return 'last note done'
  const count = eventAt(editor.score, at).notes.length
  const chord = count > 1 ? ` · note ${place.note + 1} of ${count}` : ''
  if (instrument === 'guitar') {
    // Beside a chord's note, the hands' names are more than a phone has room
    // for.
    return chord ? `0 to 4 · p i m a${chord}` : '0 to 4 left · p i m a right'
  }
  return `${handAt(editor, at)} hand, ${sideAt(editor, at)}${chord}`
}
