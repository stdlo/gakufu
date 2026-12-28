// What the table of commands says of the keys where the editor is: which
// are live, what the key hints say of them, and what a key that runs
// nothing is told.

import {
  COMMANDS,
  commandOn,
  isOffered,
  isOwn,
  keyName,
  keyOf,
  keysOf,
  offeredWhen,
  type Command,
  type KeyPress,
  type Where,
} from './commands.ts'
import { MODE_WORD, VIEW_ONLY } from './editor.ts'

// A command with the keys that run it where the editor is.
export type LiveKeys = { command: Command; keys: string[] }

// Every key that is live where the editor is, with its command: the
// mode's own before those of every mode.
export function keysIn(where: Where): LiveKeys[] {
  const live = COMMANDS.filter((command) => isOffered(command, where))
    .map((command) => ({
      command,
      keys: keysOf(command).filter((key) => commandOn(key, where) === command),
    }))
    .filter(({ keys }) => keys.length > 0)
  return [
    ...live.filter(({ command }) => isOwn(command)),
    ...live.filter(({ command }) => !isOwn(command)),
  ]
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
  const elsewhere = COMMANDS.find((command) => keysOf(command).includes(key))
  if (where.mode === 'view' && elsewhere) return VIEW_ONLY
  const mode = MODE_WORD[where.mode]
  const when = elsewhere && offeredWhen(elsewhere)
  if (when) {
    return `Not in ${mode}: ${keyName(key)} is “${elsewhere.title}” ${when}.`
  }
  const isCharacter = /^(Shift\+)?.$/.test(key)
  return isCharacter ? `${keyName(key)} does nothing in ${mode}.` : undefined
}
