// Reading the table of commands: which command a key runs where the editor
// is, and what a command's keys and modes are in words.

import { eventAt, partAt, type Instrument } from '@gakufu/core'
import { TEXT_BOXES, type Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import {
  MODE_WORD,
  partAtSelection,
  refuse,
  refuseWhileViewing,
  type Editor,
  type ModeName,
} from './editor.ts'
import { keyName } from './keyNames.ts'
import { isReading, isTyping } from './modes.ts'
import { pressedBy } from './pointer.ts'

// A command's keys: its own, the first before the one nearer the hand, and
// then the one every application has for it.
export function keysOf(command: Command): string[] {
  return [command.key, command.alsoKey, command.appKey].filter(
    (key) => key !== undefined,
  )
}

// A command's keys as the arrows are read, which is what the app shows: those
// of `keysOf`, or with the arrows doing what the letters do, no arrow that
// counts as a letter, but each arrow that counts as one of the command's. A
// text box keeps its own arrows, and so does reading.
export function keysNow(command: Command, arrows: Where['arrows']): string[] {
  const keys = keysOf(command)
  if (arrows !== 'letters' || command.box || command.reading) return keys
  const asLetters = Object.entries(ARROWS_AS_LETTERS)
  return [
    ...asLetters
      .filter(([, letter]) => keys.includes(letter))
      .map(([arrow]) => arrow),
    ...keys.filter((key) => !(key in ARROWS_AS_LETTERS)),
  ]
}

// A command's keys as a hint shows them: '← or H', or nothing.
export function keysText(
  command: Command,
  arrows: Where['arrows'],
): string | undefined {
  const keys = keysNow(command, arrows).map((key) => keyName(key))
  return keys.length > 0 ? keys.join(' or ') : undefined
}

// A key press as commands name it: 'Ctrl+Shift+Z', 'ArrowUp', 'G'. The
// Command key on a Mac counts as Ctrl.
export function keyOf(event: KeyPress): string {
  // AltGr types a character of its own, and some browsers report it as
  // Ctrl and Alt held together.
  const isAltGraph = event.getModifierState('AltGraph')
  const ctrl = (event.ctrlKey || event.metaKey) && !isAltGraph
  // With Ctrl and Alt held, a Mac types another character for a digit,
  // so the digit is read from the key's place on the keyboard.
  const digit =
    ctrl && event.altKey ? /^Digit(\d)$/.exec(event.code)?.[1] : undefined
  const typed = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const key = digit ?? typed
  // A sign that some keyboards reach only with Alt or Shift, such as '['
  // or '+', says so itself.
  const isSign = key.length === 1 && !/[A-Z0-9 ]/.test(key)
  const alt = event.altKey && !isAltGraph && !isSign
  const shift = event.shiftKey && (key.length > 1 || /[A-Z ]/.test(key))
  return (
    (ctrl ? 'Ctrl+' : '') +
    (alt ? 'Alt+' : '') +
    (shift ? 'Shift+' : '') +
    (key === 'Delete' ? 'Backspace' : key)
  )
}

// What of a key press says which key it was.
export type KeyPress = Pick<
  KeyboardEvent,
  | 'key'
  | 'code'
  | 'altKey'
  | 'ctrlKey'
  | 'metaKey'
  | 'shiftKey'
  | 'getModifierState'
>

// Where a key is pressed, as far as it decides what the key does: the
// mode, the instrument of the part the selection is in, in Lyrics whether
// the note has several words already, as those of a chord sheet do, how
// the settings have one note of a chord reached, the arrow keys read, and the
// browser's key to load the page again used, whether the score is being
// read, whether the letters are a piano's keys, and whether the score is
// compared with its original page, for one that can be.
export type Where = {
  mode: ModeName
  instrument: Instrument
  hasSeveralWords?: boolean
  chordKeys?: 'own' | 'staff'
  arrows?: 'notation' | 'letters'
  redoKey?: 'own' | 'reload'
  isReading?: boolean
  isTyping?: boolean
  comparing?: Editor['comparing']
}

// Whether a key is a letter, or a sign on the row of the piano's white keys,
// which in musical typing is a note or nothing.
export function isPlayed(key: string, where: Where): boolean {
  return where.isTyping === true && /^[A-Z;']$/.test(key)
}

// What an arrow key counts as while the settings have the arrows do what the
// letters under the right hand do: alone it moves as its letter does, and
// with Shift, up and down change the pitch as Shift with K and J do.
const ARROWS_AS_LETTERS: Record<string, string> = {
  ArrowLeft: 'H',
  ArrowDown: 'J',
  ArrowUp: 'K',
  ArrowRight: 'L',
  'Shift+ArrowDown': 'Shift+J',
  'Shift+ArrowUp': 'Shift+K',
}

// What a key counts as where the editor is. While reading, an arrow is
// what a pedal sends to turn the page, so it stays an arrow. Shift makes
// Space another key only where words are typed.
export function countedAs(key: string, where: Where): string {
  if (key === 'Shift+ ' && where.mode !== 'lyrics') return ' '
  const isLetter =
    where.arrows === 'letters' &&
    !TEXT_BOXES.includes(where.mode) &&
    !where.isReading
  return isLetter ? (ARROWS_AS_LETTERS[key] ?? key) : key
}

// The key a press counts as where the editor is. In musical typing a letter
// counts by its place, as the piano's keys do, since a German or a French
// keyboard has other letters under them.
export function keyAt(event: KeyPress, where: Where): string {
  const key = keyOf(event)
  const isLetterAlone = /^[A-Z]$/.test(key)
  const place = /^Key([A-Z])$/.exec(event.code)?.[1]
  if (where.isTyping && isLetterAlone && place) return place
  return countedAs(key, where)
}

export function whereOf(editor: Editor): Where {
  const { score, mode, selection, comparing } = editor
  const { instrument } = partAt(score, partAtSelection(editor))
  const where = { mode: mode.name, instrument, ...(comparing && { comparing }) }
  if (isReading(editor)) return { ...where, isReading: true }
  if (isTyping(editor)) return { ...where, isTyping: true }
  if (mode.name !== 'lyrics' || !selection) return where
  const { lyrics } = eventAt(score, selection.head)
  const lyric = lyrics?.find(({ verse }) => verse === mode.verse)
  const hasSeveralWords = lyric?.text.includes(' ') === true
  return { ...where, hasSeveralWords }
}

// Whether a command is a mode's own, and not one of every mode.
export function isOwn(command: Command): boolean {
  return command.in !== undefined && command.in !== 'any'
}

// Names in a row, as 'Normal, Notes, or Measures'.
export function listed(join: 'and' | 'or', names: string[]): string {
  const type = join === 'and' ? 'conjunction' : 'disjunction'
  return new Intl.ListFormat('en', { type }).format(names)
}

// What a command's button says: to a finger, its word there.
export function buttonWord(command: Command): string {
  const word = pressedBy() === 'touch' ? command.byTouch : undefined
  return word ?? command.name ?? command.title
}

// What a command is called where it is listed. A finger, which meets no mode,
// is told the word of the button that goes to one.
export function nameTold(command: Command): string {
  const isMode = command.kind === 'modes' && pressedBy() === 'touch'
  return isMode ? buttonWord(command) : command.title
}

// Where a command is offered, in words: 'in Notes', 'while editing', or for a
// finger, which meets no mode, 'with “Piano keys”'.
export function offeredWhen(command: Command): string | undefined {
  if (command.in === 'any') return undefined
  if (command.reading) return 'while reading'
  const staff = command.on
    ? ` on a ${listed('or', [command.on].flat())} staff`
    : ''
  if (command.in === undefined) return `while editing${staff}`
  const modes = [command.in].flat()
  const [first] = modes
  if (pressedBy() === 'touch' && first) {
    return first === 'view'
      ? 'while viewing'
      : `with “${buttonWord(commandById(first))}”${staff}`
  }
  const words = modes.map((mode) => MODE_WORD[mode])
  return `in ${listed('or', words)}${staff}`
}

// The mode to go to for a command that the mode that is on doesn't offer,
// by the name of the command that goes there: the first it works in, on the
// staff at hand. None where it works in no mode there, and none for a
// command of viewing, which is left by editing.
export function wayTo(command: Command, where: Where): string | undefined {
  if (command.in === undefined || command.in === 'any') return undefined
  return [command.in]
    .flat()
    .find((mode) => mode !== 'view' && isOffered(command, { ...where, mode }))
}

// The editor saying why a command its mode doesn't offer did nothing, and
// offering the mode where it works.
export function refuseUnoffered(command: Command, editor: Editor): Editor {
  const where = whereOf(editor)
  if (where.mode === 'view') return refuseWhileViewing(editor)
  if (command.on && isOffered({ ...command, on: undefined }, where)) {
    const staves = listed('or', [command.on].flat())
    return refuse(editor, `“${command.title}” is for a ${staves} staff.`)
  }
  const works = `“${command.title}” works ${offeredWhen(command)}.`
  return refuse(
    editor,
    { keys: `Not in ${MODE_WORD[where.mode]}: ${works}`, touch: works },
    wayTo(command, where),
  )
}

// Whether a command is there at all: one for comparing is not where the score is
// compared, or not compared, otherwise.
export function isThere({ comparing }: Command, where: Where): boolean {
  return !comparing || comparing === where.comparing
}

// Whether a command's key is one that the settings have on, or is no choice there.
export function isChosen(command: Command, where: Where): boolean {
  const { chordKeys, redoKey } = command
  return (
    isThere(command, where) &&
    (!chordKeys || chordKeys === where.chordKeys) &&
    (!redoKey || redoKey === where.redoKey)
  )
}

// Whether a command is offered where the editor is.
export function isOffered(command: Command, where: Where): boolean {
  if (command.on && ![command.on].flat().includes(where.instrument)) {
    return false
  }
  if (!isChosen(command, where)) return false
  if (command.reading && !where.isReading) return false
  if (command.typing && !where.isTyping) return false
  if (command.in === 'any') return true
  if (command.in === undefined) return where.mode !== 'view'
  return [command.in].flat().includes(where.mode)
}

// A command as its key and its button have it, which may be in fewer modes than
// a menu does.
export function asTool(command: Command): Command {
  return command.toolIn ? { ...command, in: command.toolIn } : command
}

// Whether a command's key runs it while reading. Nothing is selected there or
// changed, and only Edit ends it for a mode, so that a key pressed by mistake on
// a stand leaves the page as it is.
function isForReading({ edit, id }: Command): boolean {
  return !edit || id === 'edit'
}

// The command a key runs where the editor is, if it runs one. A lyric or
// chord box has the keyboard for its text, so only its own keys are
// commands there, and in musical typing a letter is a note.
export function commandOn(key: string, where: Where): Command | undefined {
  const offered = COMMANDS.filter(
    (command) =>
      keysOf(command).includes(key) &&
      !(command.isForOneWord && where.hasSeveralWords) &&
      isOffered(asTool(command), where) &&
      (!where.isReading || isForReading(command)),
  )
  if (where.isTyping) {
    const typing = offered.find((command) => command.typing)
    if (typing || isPlayed(key, where)) return typing
  }
  const own = offered.find(isOwn)
  return TEXT_BOXES.includes(where.mode) ? own : (own ?? offered[0])
}

// The command a key press runs where the editor is, if it runs one.
export function commandFor(event: KeyPress, where: Where): Command | undefined {
  return commandOn(keyAt(event, where), where)
}

// The command the toolbar knows by a name.
export function commandById(id: string): Command {
  const command = COMMANDS.find((candidate) => candidate.id === id)
  if (!command) throw new Error(`No command is named ${id}`)
  return command
}
