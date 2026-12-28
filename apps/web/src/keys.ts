// What the table of commands says of the keys where the editor is: which
// are live, what the key hints say of them, and what a key that runs
// nothing is told.

import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import { MODE_WORD, VIEW_ONLY } from './editor.ts'
import { FINGERS_OF } from './fingers.ts'
import {
  commandOn,
  isOffered,
  isOwn,
  keyName,
  keyOf,
  keysOf,
  offeredWhen,
  type KeyPress,
  type Where,
} from './lookup.ts'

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
      keys: keysOf(command).filter((key) => commandOn(key, where) === command),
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

function rank({ command }: LiveKeys): number {
  return isOwn(command) ? 0 : 1
}

// The key a hint names a command by: a single character before a longer
// name, since the hints are read at a glance.
function hintKey(keys: string[]): string {
  const key = keys.find((one) => one.length === 1) ?? keys[0] ?? ''
  return key === 'Escape' ? 'Esc' : keyName(key)
}

// What the key hints say where the editor is, one for each command that
// has a hint. Commands that follow one another with the same hint share
// it: a few as 'H L', a run of them as 'A to G'.
export function hintsIn(where: Where): string[] {
  const hinted = keysIn(where).filter(({ command }) => command.hint)
  const hints: { keys: string[]; words: string | undefined }[] = []
  for (const { command, keys } of hinted) {
    const last = hints.at(-1)
    if (last && last.words === command.hint) last.keys.push(hintKey(keys))
    else hints.push({ keys: [hintKey(keys)], words: command.hint })
  }
  return hints.map(({ keys, words }) => {
    const named =
      keys.length > 4 ? `${keys[0]} to ${keys.at(-1)}` : keys.join(' ')
    return `${named} ${words}`
  })
}

// What a key press that runs no command is told: where its key does work,
// or that it does nothing in this mode. Nothing for Escape, which is
// pressed to be sure of the mode, and for a key that types no character,
// which is the browser's or nobody's.
export function unboundNotice(
  event: KeyPress,
  where: Where,
): string | undefined {
  const key = keyOf(event)
  if (key === 'Escape') return undefined
  // Of several meanings, the one in Normal is the one to be told.
  const meanings = COMMANDS.filter((command) => keysOf(command).includes(key))
  const elsewhere =
    meanings.find((one) => isOffered(one, { ...where, mode: 'normal' })) ??
    meanings[0]
  if (where.mode === 'view' && elsewhere) return VIEW_ONLY
  const mode = MODE_WORD[where.mode]
  // A key that is a finger elsewhere is told which fingers this staff has.
  if (where.mode === 'fingers' && isFingerKey(key)) {
    return (
      `${keyName(key)} does nothing in Fingers here. ` +
      FINGERS_OF[where.instrument]
    )
  }
  const when = elsewhere && offeredWhen(elsewhere)
  if (when) {
    return `Not in ${mode}: ${keyName(key)} is “${elsewhere.title}” ${when}.`
  }
  const isCharacter = /^(Shift\+)?.$/.test(key)
  return isCharacter ? `${keyName(key)} does nothing in ${mode}.` : undefined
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
