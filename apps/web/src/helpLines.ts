// The lines Help tells the table of commands in, and which of them, and of
// the entries of how things work, a search finds.

import type { Command, Kind } from './command.ts'
import { COMMANDS } from './commands.ts'
import { keyName } from './keyNames.ts'
import { TOPIC_LINES } from './helpTopicLines.ts'
import { TOPIC_NAMES, TOPICS, type Topic } from './helpTopics.ts'
import { KIND_WORD, KINDS } from './kinds.ts'
import { isOwn, keysNow, offeredWhen, type Where } from './lookup.ts'

// Commands told in one line: the answers of one choice, or those that the
// key hints say in the same words. `also` are those of the same title that
// other modes have on other keys.
export type Line = {
  kind: Kind
  title: string
  commands: Command[]
  also: Command[]
}

function areTogether(a: Command, b: Command): boolean {
  return (
    a.kind === b.kind &&
    ((a.oneOf !== undefined && a.oneOf === b.oneOf) ||
      (a.hint !== undefined && a.hint === b.hint))
  )
}

// What a line is called: its choice, its one command, or its first and last.
function titleOf(commands: Command[]): string {
  const [first] = commands
  const last = commands.at(-1)
  if (!first || !last) return ''
  if (first.oneOf) return first.oneOf
  if (commands.length === 1) return first.title
  const join = commands.length === 2 ? ', ' : ' to '
  return `${first.title}${join}${last.title}`
}

// Every line, in the order Help has the kinds. What is for comparing a score with
// its page is told in its own entry, for whoever is offered that.
function allLines(): Line[] {
  const groups: { commands: Command[]; also: Command[] }[] = []
  const sorted = KINDS.flatMap((kind) =>
    COMMANDS.filter((one) => one.kind === kind && !one.comparing),
  )
  for (const command of sorted) {
    const last = groups.at(-1)?.commands
    const before = last?.at(-1)
    const same = groups.find(({ commands }) =>
      commands.some(({ title }) => title === command.title),
    )
    if (same) {
      // What a key does in every mode is told before what one does in its own.
      const told = [...same.commands, ...same.also, command]
      const isFirst = !isOwn(command) && same.commands.every(isOwn)
      same.commands = isFirst ? [command] : same.commands
      same.also = told.filter((one) => !same.commands.includes(one))
    } else if (last && before && areTogether(before, command)) {
      last.push(command)
    } else {
      groups.push({ commands: [command], also: [] })
    }
  }
  return groups.flatMap(({ commands, also }) =>
    commands[0]
      ? [{ kind: commands[0].kind, title: titleOf(commands), commands, also }]
      : [],
  )
}

export const LINES = allLines()

// The keys of a line, as Options has the arrows read: of one command all of
// them, and of several the first of each, or of the first and the last.
export function keysTold(
  commands: Command[],
  arrows: Where['arrows'],
): string | undefined {
  const keys = commands.flatMap((command) =>
    keysNow(command, arrows).slice(0, 1),
  )
  if (keys.length === 0) return undefined
  const [only] = commands
  if (commands.length === 1 && only) {
    return keysNow(only, arrows)
      .map((key) => keyName(key))
      .join(' or ')
  }
  const names = keys.map((key) => keyName(key))
  return names.length > 2 ? `${names[0]} to ${names.at(-1)}` : names.join(' ')
}

// The keys of a line in the modes that have others for it: '⇧← or ⇧H, in
// Measures'.
export function otherKeysTold(
  { also }: Line,
  arrows: Where['arrows'],
): string[] {
  return also.map((command) =>
    [keysTold([command], arrows), offeredWhen(command)]
      .filter(Boolean)
      .join(', '),
  )
}

// What a word of a title is called elsewhere, in British use above all.
const ALSO_CALLED: Record<string, string> = {
  measure: 'bar',
  measures: 'bars bar',
  staff: 'stave',
  staves: 'staff',
  '64th': 'hemidemisemiquaver',
  '32nd': 'demisemiquaver',
  '16th': 'semiquaver',
  eighth: 'quaver',
  quarter: 'crotchet',
  half: 'minim',
  whole: 'semibreve',
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

// Every word a line is found by: its commands' titles and names, a finger's
// among them, what is
// typed for them, and what a newcomer calls them.
function searchWords({ commands }: Line): string[] {
  const own = commands.flatMap(({ title, name, byTouch, typed, words }) =>
    [title, name, byTouch, typed, words].flatMap((text) => wordsOf(text ?? '')),
  )
  return [...own, ...own.flatMap((word) => wordsOf(ALSO_CALLED[word] ?? ''))]
}

// How well some words have every word searched for: 0 as whole words, 1 as
// the starts of words, and nothing where one is missing.
function matchIn(words: string[], searched: string[]): number | undefined {
  if (searched.every((word) => words.includes(word))) return 0
  return searched.every((word) => words.some((one) => one.startsWith(word)))
    ? 1
    : undefined
}

// The entries of how things work that a search finds.
export function topicsFound(text: string): Topic[] {
  const searched = wordsOf(text)
  if (searched.length === 0) return []
  return TOPIC_NAMES.filter((topic) => {
    const said = [TOPICS[topic].title, ...TOPIC_LINES[topic]].join(' ')
    return matchIn(wordsOf(said), searched) !== undefined
  })
}

// The lines a search finds, or nothing while no word is searched for: those
// that have its words whole, those that have words that start with them, and
// then the rest of a kind that is called by them.
export function linesFound(text: string): Line[] | undefined {
  const searched = wordsOf(text)
  if (searched.length === 0) return undefined
  return LINES.map((line) => ({
    line,
    rank:
      matchIn(searchWords(line), searched) ??
      (matchIn(wordsOf(KIND_WORD[line.kind]), searched) === undefined
        ? undefined
        : 2),
  }))
    .filter(({ rank }) => rank !== undefined)
    .toSorted((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map(({ line }) => line)
}
