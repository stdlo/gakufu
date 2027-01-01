// What the table of commands says of the keys where the editor is: which
// are live, what the key hints say of them, and what a key that runs
// nothing is told.

import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import { MODE_WORD, VIEW_ONLY, type ModeName } from './editor.ts'
import { FINGERS_OF } from './fingers.ts'
import { keyInWords, keyName } from './keyNames.ts'
import {
  asTool,
  commandOn,
  countedAs,
  isChosen,
  isOffered,
  isOwn,
  keyAt,
  isPlayed,
  keyOf,
  keysNow,
  keysOf,
  offeredWhen,
  wayTo,
  type KeyPress,
  type Where,
} from './lookup.ts'
import { inWords } from './pointer.ts'

// A command with the keys that run it where the editor is.
type LiveKeys = { command: Command; keys: string[] }

// Every key that is live where the editor is, with its command: the
// mode's own before those of every mode. Commands that do one thing, as
// going on a measure does with `]` in every mode and with `L` in
// Measures, are one line under the first of them.
export function keysIn(where: Where): LiveKeys[] {
  const live = COMMANDS.filter((command) => isOffered(command, where))
    .map((command) => ({
      command,
      keys: keysNow(command, where.arrows).filter(
        (key) => commandOn(countedAs(key, where), where) === command,
      ),
    }))
    .filter(({ keys }) => keys.length > 0)
  const lines = new Map<string, LiveKeys>()
  for (const row of live.toSorted((a, b) => rank(a) - rank(b))) {
    const line = lines.get(row.command.title)
    if (line) line.keys.push(...row.keys)
    else lines.set(row.command.title, row)
  }
  return [...lines.values()]
}

// What comparing is done with comes before what is there without it.
function rank({ command }: LiveKeys): number {
  if (command.comparing === 'on') return 0
  return isOwn(command) ? 1 : 2
}

function isModeName(id: string): id is ModeName {
  return id in MODE_WORD
}

// The commands the key hints say, in their order: where the editor is, the
// mode's own first, and in Normal the ways into the other modes before
// them, since that is where they are gone to from. The mode that is on is
// gone to already.
function hinted(where: Where): LiveKeys[] {
  const rows = keysIn(where).filter(
    ({ command }) => command.hint && command.id !== where.mode,
  )
  if (where.mode !== 'normal') return rows
  const isWayIn = ({ command: { id } }: LiveKeys) =>
    id !== undefined && isModeName(id)
  return [...rows.filter(isWayIn), ...rows.filter((row) => !isWayIn(row))]
}

// The key a hint names a command by: a single character before a longer
// name, since the hints are read at a glance.
function hintKey(keys: string[]): string {
  return keyName(keys.find((one) => one.length === 1) ?? keys[0] ?? '')
}

// A key hint: the keys, as 'H L' or 'A to G', and what they do.
export type Hint = { keys: string; does: string }

// How many hints of a mode's keys are said: what is done most in it. The last
// of the hints is the key of Help, which has the others.
const MOST_HINTS = 3

// What the key hints say where the editor is, one for each command that
// has a hint. Commands that follow one another with the same hint share
// it: a few as 'H L', a run of them as 'A to G'.
export function hintsIn(where: Where): Hint[] {
  const hints: { keys: string[]; does: string }[] = []
  for (const { command, keys } of hinted(where)) {
    const { hint: does = '' } = command
    const last = hints.at(-1)
    if (last && last.does === does) last.keys.push(hintKey(keys))
    else hints.push({ keys: [hintKey(keys)], does })
  }
  const help = keysIn(where).filter(({ command }) => command.id === 'help')
  const said = [
    ...hints.slice(0, MOST_HINTS),
    ...help.map(({ keys }) => ({ keys: [hintKey(keys)], does: 'help' })),
  ]
  return said.map(({ keys, does }) => ({
    keys: keys.length > 4 ? `${keys[0]} to ${keys.at(-1)}` : keys.join(' '),
    does,
  }))
}

// The command a key runs somewhere else. Of several meanings, the one in
// Normal is the one to be told, or else one that this staff has.
function meaningElsewhere(key: string, where: Where): Command | undefined {
  const meanings = COMMANDS.filter(
    (command) => keysOf(command).includes(key) && isChosen(command, where),
  ).map(asTool)
  return (
    meanings.find((one) => isOffered(one, { ...where, mode: 'normal' })) ??
    meanings.find((one) => wayTo(one, where)) ??
    meanings[0]
  )
}

// The command to offer beside what a key that runs nothing is told: Edit
// while viewing, in musical typing the way out of it, and otherwise the mode
// where the key does its work.
export function unboundOffer(
  event: KeyPress,
  where: Where,
): string | undefined {
  if (isPlayed(keyAt(event, where), where)) return 'typing'
  const elsewhere = meaningElsewhere(keyAt(event, where), where)
  if (!elsewhere) return undefined
  if (where.mode === 'view') return 'edit'
  return where.mode === 'fingers' && isFingerKey(keyAt(event, where))
    ? undefined
    : wayTo(elsewhere, where)
}

// Whether a press is with Ctrl and a command's somewhere else, so that what
// the browser does at it is not done beside what is said of it here.
export function isShortcutElsewhere(event: KeyPress, where: Where): boolean {
  const key = keyAt(event, where)
  return key.startsWith('Ctrl+') && meaningElsewhere(key, where) !== undefined
}

// What a key press that runs no command is told: where its key does work,
// or that it does nothing in this mode. Nothing for Tab, which goes from button
// to button in the browser, and for a key that types no character and is no
// command's, which is the browser's or nobody's.
export function unboundNotice(
  event: KeyPress,
  where: Where,
): string | undefined {
  const key = keyAt(event, where)
  // It is named as it was pressed, whatever it counts as.
  const pressed = keyInWords(keyOf(event))
  if (event.key === 'Tab') return undefined
  if (isPlayed(key, where)) return `${pressed} is no key of the piano.`
  const elsewhere = meaningElsewhere(key, where)
  if (where.mode === 'view' && elsewhere) return inWords(VIEW_ONLY)
  const mode = MODE_WORD[where.mode]
  // A key that is a finger elsewhere is told which fingers this staff has.
  if (where.mode === 'fingers' && isFingerKey(key)) {
    return (
      `${pressed} does nothing in Fingers here. ` + FINGERS_OF[where.instrument]
    )
  }
  const when = elsewhere && offeredWhen(elsewhere)
  if (when) {
    return `Not in ${mode}: ${pressed} is “${elsewhere.title}” ${when}.`
  }
  if (key === 'Shift+ArrowUp' || key === 'Shift+ArrowDown') {
    return `${pressed} selects nothing: one staff at a time.`
  }
  const isCharacter = /^(Shift\+)?.$/.test(key)
  return isCharacter ? `${pressed} does nothing in ${mode}.` : undefined
}

// Whether a key is a finger on some instrument's staff: a digit, or a
// letter that Fingers has there.
function isFingerKey(key: string): boolean {
  return (
    /^\d$/.test(key) ||
    COMMANDS.some(
      (command) => command.in === 'fingers' && keysOf(command).includes(key),
    )
  )
}
