// What Help tells of its entries: the keys of one where the editor is, read
// from the table of commands, and the entries a search finds.

import { ENTRIES, type HelpEntry } from './helpEntries.ts'
import { keyName } from './keyNames.ts'
import {
  asTool,
  commandById,
  isOffered,
  keysNow,
  type Where,
} from './lookup.ts'

// What some keys do, with the keys as they are shown: “A to G”, “U”.
export type ToldKeys = { does: string; keys: string[] }

// The first key of each command that is offered where the editor is: of a few
// commands each key, and of a run of them the first and the last.
function keysOfRun(ids: string[], where: Where): string | undefined {
  const keys = ids
    .map(commandById)
    .filter((command) => isOffered(asTool(command), where))
    .flatMap((command) => keysNow(command, where.arrows).slice(0, 1))
    .map((key) => keyName(key))
  if (keys.length === 0) return undefined
  return keys.length > 2 ? `${keys[0]} to ${keys.at(-1)}` : keys.join(' ')
}

// The keys an entry names, where the editor is. What has no key there is left
// out: a piano's fingers on a guitar's staff.
export function keysHere(entry: HelpEntry, where: Where): ToldKeys[] {
  return (ENTRIES[entry].keys ?? []).flatMap(({ does, runs }) => {
    const keys = runs.flatMap((ids) => keysOfRun(ids, where) ?? [])
    return keys.length > 0 ? [{ does, keys }] : []
  })
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

// Whether an entry has every word searched for, whole or as the start of one
// of its own.
export function isFound(entry: HelpEntry, text: string): boolean {
  const { title, lines } = ENTRIES[entry]
  const said = wordsOf([title, ...lines].join(' '))
  return wordsOf(text).every((word) => said.some((one) => one.startsWith(word)))
}
