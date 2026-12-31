// The marks on single notes, of a chord as well: the parentheses round one, the
// larger head of one that is brought out, and the circle round a finger's
// number.

import {
  eventAt,
  partAt,
  setNoteFlag,
  tiedChain,
  type EventRef,
  type NoteFlag,
  type NoteRef,
} from '@gakufu/core'
import { apply, pickedNote, refuse, selected, type Editor } from './editor.ts'

// The note picked in its chord, or every note that is selected.
function selectedNotes(editor: Editor): NoteRef[] {
  const picked = pickedNote(editor)
  if (picked) return [picked]
  return selected(editor).flatMap((at) =>
    eventAt(editor.score, at).notes.map((_, place) => ({ at, place })),
  )
}

// The pieces of the events that these notes are in, where barlines cut them
// into tied ones, by what each of them gives.
function inPieces(
  notes: NoteRef[],
  pieces: (at: EventRef) => EventRef[],
): NoteRef[] {
  return notes.flatMap(({ at, place }) =>
    pieces(at).map((piece) => ({ at: piece, place })),
  )
}

function allHave(editor: Editor, notes: NoteRef[], flag: NoteFlag): boolean {
  return (
    notes.length > 0 &&
    notes.every(({ at, place }) =>
      Boolean(eventAt(editor.score, at).notes[place]?.[flag]),
    )
  )
}

// Puts a mark on these notes, or takes it off when all of them have it.
function toggle(editor: Editor, notes: NoteRef[], flag: NoteFlag): Editor {
  return apply(editor, (score) =>
    setNoteFlag(score, notes, flag, !allHave(editor, notes, flag)),
  )
}

// A note in parentheses has them on all the pieces it is tied from.
function wholeNotes(editor: Editor): NoteRef[] {
  return inPieces(selectedNotes(editor), (at) => tiedChain(editor.score, at))
}

export function parentheses(editor: Editor): Editor {
  const notes = wholeNotes(editor)
  return notes.length === 0
    ? refuse(editor, 'Parentheses go round a note.')
    : toggle(editor, notes, 'inParentheses')
}

export function isInParentheses(editor: Editor): boolean {
  return allHave(editor, wholeNotes(editor), 'inParentheses')
}

// Where the notes are struck: the first of the pieces of each.
function struckNotes(editor: Editor): NoteRef[] {
  return inPieces(selectedNotes(editor), (at) =>
    tiedChain(editor.score, at).slice(0, 1),
  )
}

export function bringOut(editor: Editor): Editor {
  const notes = struckNotes(editor)
  if (notes.length === 0) return refuse(editor, 'Only a note is brought out.')
  return toggle(editor, notes, 'broughtOut')
}

export function isBroughtOut(editor: Editor): boolean {
  return allHave(editor, struckNotes(editor), 'broughtOut')
}

function fingeredNotes(editor: Editor): NoteRef[] {
  return struckNotes(editor).filter(
    ({ at, place }) =>
      eventAt(editor.score, at).notes[place]?.finger !== undefined,
  )
}

export function isFingerCircled(editor: Editor): boolean {
  return allHave(editor, fingeredNotes(editor), 'fingerCircled')
}

export function circleFinger(editor: Editor): Editor {
  const fingered = fingeredNotes(editor)
  const [first] = fingered
  if (!first) {
    return refuse(editor, 'The selected notes have no finger to circle.')
  }
  return partAt(editor.score, first.at.part).instrument === 'piano'
    ? toggle(editor, fingered, 'fingerCircled')
    : refuse(editor, 'On a guitar a number in a circle is a string’s.')
}
