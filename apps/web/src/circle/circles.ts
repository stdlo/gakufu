// What is on each circle: the choices for a note, a rest, a measure, a word, a
// chord name, and a finger's number. What two of them share stands in the same
// place on both.

import {
  eventAt,
  fingersOf,
  isRest,
  partAt,
  PLUCKING_FINGERS,
  setChordSymbol,
  setLyric,
  toggleTie,
  type DurationBase,
} from '@gakufu/core'
import { finger } from '../changes.ts'
import { pick } from '../chordNotes.ts'
import type { Command } from '../command.ts'
import {
  apply,
  hasEvent,
  NORMAL,
  pickedNote,
  sameEvent,
  type EditingMode,
  type Editor,
} from '../editor.ts'
import type { IconName } from '../icons.tsx'
import { commandById } from '../lookup.ts'
import { DOT, FLAT, REPEAT_SIGNS, REST, SHARP } from '../noteTools.tsx'
import { LENGTH_GLYPH } from '../pictures.ts'
import type { Point, Way } from './ring.ts'

export type CircleKind =
  | 'note'
  | 'rest'
  | 'measure'
  | 'word'
  | 'chordName'
  | 'finger'

// What stands for each kind of thing that has a circle.
export const KIND_SIGN: Record<CircleKind, Sign> = {
  note: { glyph: LENGTH_GLYPH.quarter, kind: 'note' },
  rest: { glyph: REST, kind: 'centred' },
  measure: { icon: 'measure' },
  word: { symbol: 'la' },
  chordName: { symbol: 'C' },
  finger: { symbol: '1' },
}

// What a circle is opened for, and where: round the finger that holds it, which
// is still down, or at the button.
export type Held = {
  kind: CircleKind
  // The verse a word is in.
  verse: number
  at: Point
  // The finger or the pencil that is down on it.
  by?: { pointerId: number }
  // The editor as it was before, where notes were being written, for that to go
  // on where it was.
  writing?: Editor
}

// What stands in a choice: an icon, a character of the music font, or a letter.
// A note stands on its line, an accidental is centred on it, a dot is small and
// drawn larger, and a barline is as tall as a staff and drawn smaller.
export type Sign =
  | { icon: IconName }
  | { glyph: string; kind: 'note' | 'centred' | 'small' | 'tall' }
  | { symbol: string }

export type Choice = {
  way: Way
  word: string
  sign: Sign
  // Whether it is in force on what is held, for one that says so.
  isOn?: boolean
  // A command to run, or the choices of a second circle, or, with neither, the
  // list of everything else.
  command?: Command
  ring?: Choice[]
  // What is said once it is made, for one that takes away what is written or
  // writes over it. A slide has to come to rest on one of these.
  takesAway?: string
}

// The way back from Length has none of them, for a finger that goes back.
const LENGTHS: [Way, DurationBase, string][] = [
  ['n', 'whole', 'Whole'],
  ['ne', 'half', 'Half'],
  ['e', 'quarter', 'Quarter'],
  ['se', 'eighth', 'Eighth'],
  ['s', '16th', '16th'],
  ['sw', '32nd', '32nd'],
]

function lengthOf(editor: Editor): Choice {
  const head = editor.selection?.head
  const now =
    head && hasEvent(editor.score, head)
      ? eventAt(editor.score, head).duration
      : undefined
  return {
    way: 'e',
    word: 'Length',
    sign: { glyph: LENGTH_GLYPH.quarter, kind: 'note' },
    ring: [
      ...LENGTHS.map(([way, base, word]) => ({
        way,
        word,
        sign: { glyph: LENGTH_GLYPH[base], kind: 'note' as const },
        isOn: now?.base === base,
        command: commandById(`length-${base}`),
      })),
      {
        way: 'nw',
        word: 'Dot',
        sign: { glyph: DOT, kind: 'small' },
        isOn: (now?.dots ?? 0) > 0,
        command: commandById('dot'),
      },
    ],
  }
}

// A tie where the note goes on to the same pitch, and otherwise a slur.
function joinOf({ score, selection }: Editor): Choice {
  const isTie =
    selection !== undefined &&
    sameEvent(selection.anchor, selection.head) &&
    toggleTie(score, selection.head) !== score
  return {
    way: 'ne',
    word: isTie ? 'Tie' : 'Slur',
    sign: { icon: 'slur' },
    command: commandById(isTie ? 'tie' : 'slur'),
  }
}

// Takes away the finger that is held, and leaves the others of its chord. On a
// guitar's page that is the plucking one, and the fretting one stays.
function withoutFinger(editor: Editor): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const isGuitar = partAt(editor.score, head.part).instrument === 'guitar'
  if (!isGuitar) return finger(editor, '')
  const picked = pickedNote(editor)
  const notes = picked ? [picked.note] : eventAt(editor.score, head).notes
  return finger(editor, notes.map((note) => note.finger ?? '-').join(' '))
}

// Gives a finger to the note that is held, and to a chord held whole its
// lowest note that has none, so that one after another goes up the chord. On a
// guitar the fretting finger and the plucking one are kept beside each other.
function withFinger(editor: Editor, one: string): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const { notes } = eventAt(editor.score, head)
  const isPluck = PLUCKING_FINGERS.some((pluck) => pluck === one)
  const free = notes.findIndex((note) =>
    isPluck ? note.pluck === undefined : note.finger === undefined,
  )
  const place = pickedNote(editor)?.place ?? Math.max(0, free)
  const { finger: number = '', pluck = '' } = notes[place] ?? {}
  const typed = isPluck ? `${number}${one}` : `${one}${pluck}`
  const fingered = finger(pick(editor, head, place), typed)
  return { ...fingered, selection: editor.selection }
}

// Clockwise from the top, with the way back from Finger last, which only a guitar
// has a finger for.
const FINGER_WAYS: Way[] = ['n', 'ne', 'se', 's', 'sw', 'w', 'nw', 'e']

function fingerOf(editor: Editor): Choice | undefined {
  const head = editor.selection?.head
  const { instrument } = partAt(editor.score, head?.part ?? 0)
  if (instrument === 'recorder') return undefined
  // An open string is the one that a guitar's circle has no place for.
  const numbers = fingersOf(instrument).filter((number) => number > 0)
  const plucking = instrument === 'guitar' ? PLUCKING_FINGERS : []
  const fingers = [...numbers, ...plucking].map(String)
  return {
    way: 'w',
    word: 'Finger',
    sign: { symbol: '1' },
    ring: fingers.flatMap((one, index) => {
      const way = FINGER_WAYS[index]
      const command: Command = {
        kind: 'fingers',
        title: `Finger ${one}`,
        edit: (current) => withFinger(current, one),
      }
      return way ? [{ way, word: '', sign: { symbol: one }, command }] : []
    }),
  }
}

// Near the left or the right edge the circle moves away from the finger, which is
// then on the choice at that side, and a second tap on the note would make it.
// So Delete stands at a slant, where neither edge leaves the finger, and at the
// left is Finger, which changes nothing by itself.
const DELETE: Choice = {
  way: 'nw',
  word: 'Delete',
  sign: { icon: 'erase' },
  command: commandById('delete'),
  takesAway: 'Deleted',
}

const MORE: Choice = { way: 'sw', word: 'More', sign: { icon: 'plus' } }

function goTo(mode: EditingMode): (editor: Editor) => Editor {
  return (editor) => ({ ...editor, mode })
}

// What is written at a note is changed by typing it anew, and taken away by
// writing nothing there.
function changeOf(title: string, mode: EditingMode): Choice {
  return {
    way: 'se',
    word: 'Change',
    sign: { icon: 'pencil' },
    command: { kind: 'modes', title, edit: goTo(mode) },
  }
}

function deleteOf(title: string, edit: (editor: Editor) => Editor): Choice {
  return { ...DELETE, command: { kind: 'notes', title, edit } }
}

function wordCircle(verse: number): Choice[] {
  return [
    changeOf('Change the word', { name: 'lyrics', verse }),
    MORE,
    deleteOf('Delete the word', (editor) => {
      const head = editor.selection?.head
      return head
        ? apply(editor, (score) => setLyric(score, head, verse, ''))
        : editor
    }),
  ]
}

const CHORD_NAME_CIRCLE: Choice[] = [
  changeOf('Change the chord name', { name: 'chords' }),
  MORE,
  deleteOf('Delete the chord name', (editor) => {
    const head = editor.selection?.head
    return head
      ? apply(editor, (score) => setChordSymbol(score, head, ''))
      : editor
  }),
]

function noteCircle(editor: Editor): (Choice | undefined)[] {
  return [
    {
      way: 'n',
      word: 'Sharp',
      sign: { glyph: SHARP, kind: 'centred' },
      command: commandById('sharpen'),
    },
    joinOf(editor),
    lengthOf(editor),
    {
      way: 'se',
      word: 'Word',
      sign: { symbol: 'la' },
      command: commandById('lyrics'),
    },
    {
      way: 's',
      word: 'Flat',
      sign: { glyph: FLAT, kind: 'centred' },
      command: commandById('flatten'),
    },
    MORE,
    fingerOf(editor),
    DELETE,
  ]
}

function measureCircle(editor: Editor): (Choice | undefined)[] {
  const { score, selection, mode } = editor
  const part = partAt(score, selection?.head.part ?? 0)
  return [
    {
      way: 'n',
      word: 'Copy',
      sign: { icon: 'copy' },
      command: commandById('copy'),
    },
    {
      way: 'ne',
      word: 'Repeats',
      sign: { glyph: REPEAT_SIGNS, kind: 'tall' },
      command: commandById('repeats'),
    },
    {
      way: 'e',
      word: 'Add',
      sign: { icon: 'measure' },
      command: commandById('addMeasure'),
    },
    part.staves.length > 1
      ? {
          way: 'se',
          word: 'Both staves',
          sign: { symbol: '{' },
          isOn: mode.name === 'measures' && mode.staves === 'part',
          command: commandById('staves'),
        }
      : undefined,
    {
      way: 's',
      word: 'Paste',
      sign: { icon: 'paste' },
      command: commandById('paste'),
      takesAway: 'Pasted',
    },
    MORE,
    { ...DELETE, command: commandById('deleteMeasures') },
  ]
}

function restCircle(editor: Editor): Choice[] {
  return [
    {
      way: 'n',
      word: 'Note',
      sign: { icon: 'note' },
      command: commandById('addAbove'),
    },
    lengthOf(editor),
    MORE,
    DELETE,
  ]
}

function fingerCircle(editor: Editor): (Choice | undefined)[] {
  return [MORE, fingerOf(editor), deleteOf('Delete the finger', withoutFinger)]
}

function circleOf(editor: Editor, { kind, verse }: Held) {
  if (kind === 'word') return wordCircle(verse)
  if (kind === 'chordName') return CHORD_NAME_CIRCLE
  if (kind === 'finger') return fingerCircle(editor)
  if (kind === 'measure') return measureCircle(editor)
  if (kind === 'rest') return restCircle(editor)
  return noteCircle(editor)
}

export function choicesFor(editor: Editor, held: Held): Choice[] {
  return circleOf(editor, held).filter((choice) => choice !== undefined)
}

// The circle for what is selected, as the button opens it: for a word, a chord
// name, or a finger where a finger tapped that while viewing.
export function kindSelected(
  editor: Pick<Editor, 'mode' | 'score' | 'selection'>,
): Pick<Held, 'kind' | 'verse'> | undefined {
  const { mode, score, selection } = editor
  const at = (mode.name === 'view' ? mode.touched : mode) ?? NORMAL
  const head = selection?.head
  if (!head || !hasEvent(score, head)) return undefined
  if (at.name === 'lyrics') return { kind: 'word', verse: at.verse }
  if (at.name === 'chords') return { kind: 'chordName', verse: 1 }
  if (at.name === 'measures') return { kind: 'measure', verse: 1 }
  const isOnRest = isRest(eventAt(score, head))
  if (at.name === 'fingers' && !isOnRest) return { kind: 'finger', verse: 1 }
  return { kind: isOnRest ? 'rest' : 'note', verse: 1 }
}

// The mode that a choice is made in, whatever the score is in: a choice is for
// what is held, and while notes are written a command is for the next one.
export function modeFor(
  { kind }: Pick<Held, 'kind'>,
  editor: Editor,
): EditingMode {
  if (kind === 'measure') {
    return editor.mode.name === 'measures'
      ? editor.mode
      : { name: 'measures', staves: 'one' }
  }
  return NORMAL
}
