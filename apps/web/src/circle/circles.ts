// What can be done with each thing on the page, as one table: a circle has the
// choices that have a place on it, and the menu of a right click has them all, in
// the table's order. What two circles share stands in the same place on both.

import {
  eventAt,
  fingersOf,
  isRest,
  partAt,
  PLUCKING_FINGERS,
  setChordSymbol,
  setLyric,
  type Duration,
} from '@gakufu/core'
import { finger, removePlucks } from '../changes.ts'
import type { Command } from '../command.ts'
import {
  apply,
  firstEvent,
  hasEvent,
  MARKING,
  NORMAL,
  sameEvent,
  type EditingMode,
  type Editor,
} from '../editor.ts'
import type { IconName } from '../icons.tsx'
import { nextLength } from '../lengths.ts'
import { commandById } from '../lookup.ts'
import { isMarking } from '../modes.ts'
import { DOT, FLAT, LENGTH_GLYPH, SHARP } from '../pictures.ts'
import {
  isPlaying,
  setSpeed,
  speedNow,
  stopPlayback,
  togglePlayback,
} from '../playback.ts'
import { select } from '../selection.ts'
import { percentOf, steppedSpeed } from '../speeds.ts'
import type { Tap } from '../underPointer.ts'
import type { Point, Way } from './ring.ts'

// What has a circle.
const WITH_CIRCLE = ['note', 'rest', 'several', 'measure'] as const

export type HeldKind =
  | (typeof WITH_CIRCLE)[number]
  // These have a menu at a right click alone.
  | 'word'
  | 'chordName'
  | 'finger'
  | 'page'
  | 'playing'

export function hasCircle(kind: HeldKind): boolean {
  return WITH_CIRCLE.some((one) => one === kind)
}

// What is held, before it is known where.
export type Chosen = Pick<Held, 'kind' | 'verse' | 'isOnEveryStaff'>

// What is for the score as it is read and played, and changes nothing in it: a
// choice there leaves the score as it is viewed.
export function isOfThePage(kind: HeldKind): boolean {
  return kind === 'page' || kind === 'playing'
}

// What a circle of the score is opened for, and where.
export type Held = Opened & {
  kind: HeldKind
  // The verse a word is in.
  verse: number
  // Whether a measure is taken on every staff of its part.
  isOnEveryStaff?: boolean
  // The editor as it was before, where notes were being written, for that to go
  // on where it was.
  writing?: Editor
}

// Where a circle is opened: round the finger that holds what it is for, which is
// still down, at its usual place for a tap, or at the pointer of a right click,
// where its choices are the lines of a menu unless the circle is asked for there
// too. It comes out of `at`.
export type Opened = {
  at: Point
  place: 'finger' | 'usual' | 'pointer'
  // Where the middle of the circle stands, where that is known: at its usual
  // place, and once its middle has taken something else.
  stands?: Point
  // The finger or the pencil that is down on it.
  by?: { pointerId: number }
  // What a second tap does, soon after the one that opened the circle and at
  // its place, where the circle now lies over the music.
  onTapAgain?: (tap: Tap) => void
}

// What stands in a choice: an icon, a character of the music font, or a letter.
// A note stands on its line, an accidental is centred on it, a dot is small and
// drawn larger, and a barline is as tall as a staff and drawn smaller.
export type Sign =
  | { icon: IconName }
  | { glyph: string; kind: 'note' | 'centred' | 'small' | 'tall' }
  | { symbol: string }

export type Choice = Shown & {
  // Its place on the circle. One without is in the menu alone.
  way?: Way
  // A command to run, or the choices that take the menu's place, or, with
  // neither, the list of everything else.
  command?: Command
  holds?: Choice[]
}

// What a choice looks like and how it is made, whatever it does.
export type Shown = {
  word: string
  sign: Sign
  // Whether it is in force on what is held, for one that says so.
  isOn?: boolean
  // What is said once it is made, for one that takes away what is written or
  // writes over it. A slide always has to come to rest on one of these.
  takesAway?: string
  // A tap makes it and leaves the circle open at its usual place, for the next.
  isRepeated?: true
  // It stands apart from the lines over it in a menu.
  isApart?: true
  // Why it does nothing now, where its command says so. It keeps its place.
  idle?: string | undefined
}

// Takes away the finger that is held, and leaves the others of its chord. On a
// guitar's page that is the plucking one, and the fretting one stays.
function withoutFinger(editor: Editor): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const isGuitar = partAt(editor.score, head.part).instrument === 'guitar'
  return isGuitar ? removePlucks(editor) : finger(editor, '')
}

function fingerOf(editor: Editor): Choice | undefined {
  const head = editor.selection?.head
  const { instrument } = partAt(editor.score, head?.part ?? 0)
  if (instrument === 'recorder') return undefined
  const numbers = fingersOf(instrument).filter((number) => number > 0)
  const plucking = instrument === 'guitar' ? PLUCKING_FINGERS : []
  return {
    word: 'Finger',
    sign: { symbol: '1' },
    holds: [...numbers, ...plucking].map(String).map((one) => ({
      word: one,
      sign: { symbol: one },
      command: {
        kind: 'fingers',
        title: `Finger ${one}`,
        edit: (current) => finger(current, one),
      },
    })),
  }
}

// What takes away stands low at the left, and the way to everything else low at
// the right, both at a slant, where neither edge of the screen leaves the finger
// that holds a note: a second tap on the note would make that choice.
const DELETE: Choice = {
  way: 'sw',
  word: 'Delete',
  sign: { icon: 'trash' },
  command: commandById('delete'),
  takesAway: 'Deleted',
  isApart: true,
}

const MORE: Choice = {
  way: 'se',
  word: 'More',
  sign: { symbol: '•••' },
  isApart: true,
}

function goTo(mode: EditingMode): (editor: Editor) => Editor {
  return (editor) => ({ ...editor, mode })
}

// What is written at a note is changed by typing it anew, and taken away by
// writing nothing there.
function changeOf(title: string, mode: EditingMode): Choice {
  return {
    word: 'Change',
    sign: { icon: 'pencil' },
    command: { kind: 'modes', title, edit: goTo(mode) },
  }
}

function deleteOf(title: string, edit: (editor: Editor) => Editor): Choice {
  return { ...DELETE, command: { kind: 'notes', title, edit } }
}

function wordMenu(verse: number): Choice[] {
  return [
    changeOf('Change the word', { name: 'lyrics', verse }),
    deleteOf('Delete the word', (editor) => {
      const head = editor.selection?.head
      return head
        ? apply(editor, (score) => setLyric(score, head, verse, ''))
        : editor
    }),
    MORE,
  ]
}

const CHORD_NAME_MENU: Choice[] = [
  changeOf('Change the chord name', { name: 'chords' }),
  deleteOf('Delete the chord name', (editor) => {
    const head = editor.selection?.head
    return head
      ? apply(editor, (score) => setChordSymbol(score, head, ''))
      : editor
  }),
  MORE,
]

const COPY: Choice = {
  word: 'Copy',
  sign: { icon: 'copy' },
  command: commandById('copy'),
}
const PASTE: Choice = {
  word: 'Paste',
  sign: { icon: 'paste' },
  command: commandById('paste'),
  takesAway: 'Pasted',
}

// Up is higher and down is lower, as on the staff, and to the right is longer, as
// time goes. Whoever taps goes on by steps until it is right.
const HIGHER: Choice = {
  way: 'n',
  word: 'Higher',
  sign: { icon: 'up' },
  command: commandById('up'),
  isRepeated: true,
}
const LOWER: Choice = {
  way: 's',
  word: 'Lower',
  sign: { icon: 'down' },
  command: commandById('down'),
  isRepeated: true,
}
export const FLATTER: Choice = {
  word: 'Flat',
  sign: { glyph: FLAT, kind: 'centred' },
  command: commandById('flatten'),
  isRepeated: true,
}
export const SHARPER: Choice = {
  word: 'Sharp',
  sign: { glyph: SHARP, kind: 'centred' },
  command: commandById('sharpen'),
  isRepeated: true,
}

// Each shows the length it gives, or where it gives none, the one there is.
function lengthsOf(editor: Editor): Choice[] {
  const head = editor.selection?.head
  const now = head && eventAt(editor.score, head).duration
  const signOf = (length: Duration | undefined): Sign => {
    const { base, dots } = length ?? now ?? editor.duration
    return { glyph: LENGTH_GLYPH[base] + DOT.repeat(dots), kind: 'note' }
  }
  return [
    {
      way: 'w',
      word: 'Shorter',
      sign: signOf(nextLength(editor, -1)),
      command: commandById('shorter'),
      isRepeated: true,
    },
    {
      way: 'e',
      word: 'Longer',
      sign: signOf(nextLength(editor, 1)),
      command: commandById('longer'),
      isRepeated: true,
    },
  ]
}

// Copy and Paste stand side by side at the top of a circle with room for them.
const COPY_AND_PASTE: Choice[] = [
  { ...COPY, way: 'ne' },
  { ...PASTE, way: 'nw' },
]

// On a note, Delete leaves a rest.
function noteChoices(editor: Editor): Choice[] {
  return [
    HIGHER,
    LOWER,
    ...lengthsOf(editor),
    { ...FLATTER, way: 'nw' },
    { ...SHARPER, way: 'ne' },
    {
      word: 'Write after',
      sign: { icon: 'plus' },
      command: commandById('writeAfter'),
    },
    COPY,
    PASTE,
    { ...DELETE, takesAway: 'Now it’s a rest' },
    MORE,
  ]
}

// A rest has no height, so what is written in its place stands at the top.
function restChoices(editor: Editor): Choice[] {
  return [
    {
      way: 'n',
      word: 'Write here',
      sign: { icon: 'pencil' },
      command: commandById('notes'),
    },
    ...lengthsOf(editor),
    ...COPY_AND_PASTE,
    DELETE,
    MORE,
  ]
}

// Several notes that a finger was drawn across: what is done to all of them.
function severalChoices(editor: Editor): Choice[] {
  return [
    HIGHER,
    LOWER,
    ...lengthsOf(editor),
    FLATTER,
    SHARPER,
    ...COPY_AND_PASTE,
    DELETE,
    MORE,
  ]
}

// The middle of its circle takes both hands, which the menu has a line for.
function measureChoices({ score, selection, mode }: Editor): Choice[] {
  const part = partAt(score, selection?.head.part ?? 0)
  const bothStaves: Choice = {
    word: 'Both hands',
    sign: { symbol: '{' },
    isOn: mode.name === 'measures' && mode.staves === 'part',
    command: commandById('staves'),
  }
  return [
    HIGHER,
    LOWER,
    {
      way: 'w',
      word: 'Add before',
      sign: { icon: 'addBefore' },
      command: commandById('addMeasureBefore'),
    },
    {
      way: 'e',
      word: 'Add after',
      sign: { icon: 'addAfter' },
      command: commandById('addMeasure'),
    },
    ...(part.staves.length > 1 ? [bothStaves] : []),
    ...COPY_AND_PASTE,
    { ...DELETE, command: commandById('deleteMeasures') },
    MORE,
  ]
}

// How fast the score is played, the score's own speed first.
const SPEEDS = [1, 1.1, 1.25, 1.5, 0.5, 0.6, 0.75, 0.85]

function speedTo(speed: number): Command {
  return {
    kind: 'playing',
    in: 'any',
    title: `Play at ${percentOf(speed)}`,
    act: () => setSpeed(speed),
  }
}

function speedOf(): Choice {
  return {
    word: 'Speed',
    sign: { icon: 'metronome' },
    holds: SPEEDS.map((speed) => ({
      word: percentOf(speed),
      sign: { icon: 'metronome' },
      isOn: speedNow() === speed,
      command: speedTo(speed),
    })),
  }
}

const FROM_THE_START: Command = {
  kind: 'playing',
  in: 'any',
  title: 'Play from the start',
  act: () => {
    stopPlayback()
    togglePlayback()
  },
  edit: (editor) => {
    const first = firstEvent(editor.score)
    return first ? select(editor, first) : editor
  },
}

// What goes with reading a score, which a right click beside the music has.
const PAGE_MENU: Choice[] = [
  {
    word: 'Fingering',
    sign: { icon: 'panel' },
    command: commandById('panel'),
  },
  { word: 'Piano', sign: { icon: 'piano' }, command: commandById('piano') },
  { word: 'Edit', sign: { icon: 'pencil' }, command: commandById('edit') },
  {
    word: 'From the start',
    sign: { icon: 'play' },
    command: FROM_THE_START,
  },
  { word: 'Repeat', sign: { icon: 'repeat' }, command: commandById('repeat') },
  {
    word: 'Full screen',
    sign: { icon: 'expand' },
    command: {
      kind: 'playing',
      in: 'any',
      title: 'Full screen',
      act: (shell) => shell.toggleFullScreen(),
    },
  },
]

// While the score plays.
function playingMenu(): Choice[] {
  return [
    {
      word: 'Faster',
      sign: { icon: 'up' },
      command: speedTo(steppedSpeed(speedNow(), 1)),
    },
    {
      word: 'Slower',
      sign: { icon: 'down' },
      command: speedTo(steppedSpeed(speedNow(), -1)),
    },
    { word: 'Pause', sign: { icon: 'pause' }, command: commandById('play') },
    {
      word: 'From the start',
      sign: { icon: 'play' },
      command: FROM_THE_START,
    },
    {
      word: 'Stop',
      sign: { icon: 'stop' },
      command: {
        kind: 'playing',
        in: 'any',
        title: 'Stop',
        act: stopPlayback,
      },
    },
  ]
}

function fingerMenu(editor: Editor): Choice[] {
  const fingers = fingerOf(editor)
  return [
    ...(fingers ? [fingers] : []),
    deleteOf('Delete the finger', withoutFinger),
    MORE,
  ]
}

function choicesOf(editor: Editor, { kind, verse }: Chosen): Choice[] {
  if (kind === 'page') return [...PAGE_MENU, speedOf(), MORE]
  if (kind === 'playing') return playingMenu()
  if (kind === 'several') return severalChoices(editor)
  if (kind === 'word') return wordMenu(verse)
  if (kind === 'chordName') return CHORD_NAME_MENU
  if (kind === 'finger') return fingerMenu(editor)
  if (kind === 'measure') return measureChoices(editor)
  if (kind === 'rest') return restChoices(editor)
  return noteChoices(editor)
}

export function choicesFor(editor: Editor, chosen: Chosen): Choice[] {
  return choicesOf(editor, chosen).map((choice) => ({
    ...choice,
    idle: choice.command?.idle?.(editor),
  }))
}

// The places of a circle in the order that a row has them, where each of a pair
// stands on the side that it is for: what makes less before what makes more.
const ALONG_A_ROW: Way[] = ['nw', 'ne', 's', 'n', 'w', 'e', 'sw', 'se']

// What a circle has, side by side.
export function inARow(choices: Choice[]): Choice[] {
  return ALONG_A_ROW.flatMap((way) =>
    choices.filter((choice) => choice.way === way),
  )
}

// What is selected: a word, a chord name, or a finger where that was touched while
// viewing.
export function kindSelected(
  editor: Pick<Editor, 'mode' | 'score' | 'selection'>,
): Chosen | undefined {
  const { mode, score, selection } = editor
  const at = (mode.name === 'view' ? mode.touched : mode) ?? NORMAL
  const head = selection?.head
  if (!head || !hasEvent(score, head)) return undefined
  if (at.name === 'lyrics') return { kind: 'word', verse: at.verse }
  if (at.name === 'chords') return { kind: 'chordName', verse: 1 }
  if (at.name === 'measures') {
    const isOnEveryStaff = at.staves === 'part'
    return { kind: 'measure', verse: 1, isOnEveryStaff }
  }
  const isOnRest = isRest(eventAt(score, head))
  if (at.name === 'fingers' && !isOnRest) return { kind: 'finger', verse: 1 }
  if (!sameEvent(selection.anchor, head)) return { kind: 'several', verse: 1 }
  return { kind: isOnRest ? 'rest' : 'note', verse: 1 }
}

// What a right click beside the music is for: the page, or while the score
// plays, the playing.
export function kindOfPage(): Chosen {
  return { kind: isPlaying() ? 'playing' : 'page', verse: 1 }
}

// The mode that a choice is made in, whatever the score is in: a choice is for
// what is held, and while notes are written a command is for the next one.
export function modeFor(
  { kind, isOnEveryStaff = false }: Pick<Chosen, 'kind' | 'isOnEveryStaff'>,
  { mode }: Editor,
): EditingMode {
  if (kind !== 'measure') return isMarking({ mode }) ? MARKING : NORMAL
  const staves = isOnEveryStaff ? 'part' : 'one'
  return mode.name === 'measures'
    ? { ...mode, staves }
    : { name: 'measures', staves }
}
