// What the words the app shows keep to, as docs/interface.md says.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { COMMANDS } from '../src/commands.ts'
import { ENTRIES, TOPIC_NAMES } from '../src/helpEntries.ts'
import { shownWords, type Shown } from './shownWords.ts'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

test('every apostrophe the app shows is a curly one', async () => {
  const straight: string[] = []
  for await (const name of glob('{apps/web,packages/*}/src/**/*.{ts,tsx}', {
    cwd: ROOT,
  })) {
    const source = await readFile(ROOT + name, 'utf8')
    const code = source.replaceAll(/\/\*[^]*?\*\/|(?<!:)\/\/.*$/gm, '')
    for (const line of code.split('\n')) {
      if (/[\w})”]'(s|t|re|ll|ve|d|m)\b/.test(line)) {
        straight.push(`${name}: ${line.trim()}`)
      }
    }
  }
  assert.deepEqual(straight, [])
})

// The most letters each kind of words has.
const LONGEST = { label: 28, notice: 64, explanation: 120 }

// Where the app explains.
const EXPLAINS = /\/helpEntries\.ts$/

function longerThan(shown: Shown[], most: (file: string) => number): string[] {
  return shown
    .filter(({ file, text }) => text.length > most(file))
    .map(({ file, text }) => `${file}: ${text}`)
}

test('a command’s title, its button’s name, and its key hint are no longer than a label', () => {
  const long = COMMANDS.flatMap(({ title, oneOf, name = '', hint = '' }) => {
    // An answer of a choice is said as the choice and the answer.
    const said = oneOf ? [oneOf, title.slice(title.indexOf(': ') + 2)] : [title]
    return [...said, name, hint].filter((words) => words.length > LONGEST.label)
  })
  assert.deepEqual(long, [])
})

test('what a command asks for is no longer than a notice', () => {
  const long = COMMANDS.flatMap(({ ask = '', unanswered = '' }) =>
    [ask, unanswered].filter((words) => words.length > LONGEST.notice),
  )
  assert.deepEqual(long, [])
})

test('no label, accessible name, or what a control says of itself is longer than a label', async () => {
  const { labels } = await shownWords()
  assert.deepEqual(
    longerThan(labels, () => LONGEST.label),
    [],
  )
})

test('no element is given a tooltip of the browser’s', async () => {
  const { tooltips } = await shownWords()
  assert.deepEqual(tooltips, [])
})

test('no numbered step is longer than an explanation', async () => {
  const { steps } = await shownWords()
  assert.notEqual(steps.length, 0)
  assert.deepEqual(
    longerThan(steps, () => LONGEST.explanation),
    [],
  )
})

test('no line of an import’s report is longer than a notice', async () => {
  const { reported } = await shownWords()
  assert.notEqual(reported.length, 0)
  assert.deepEqual(
    longerThan(reported, () => LONGEST.notice),
    [],
  )
})

test('no sentence is longer than a notice, or where the app explains than an explanation', async () => {
  const { sentences } = await shownWords()
  assert.deepEqual(
    longerThan(sentences, (file) =>
      EXPLAINS.test(file) ? LONGEST.explanation : LONGEST.notice,
    ),
    [],
  )
})

// Help is what a person does, in words to read in a few minutes. A count that
// differs is a change to Help: see that it is still short, then write the new
// count here.
test('Help has thirteen entries in its list, and is 1,500 words or so in all', () => {
  assert.equal(TOPIC_NAMES.length, 13)
  const words = Object.values(ENTRIES)
    .flatMap(({ title, lines }) => [title, ...lines])
    .flatMap((line) => line.match(/[\p{L}\p{N}][\p{L}\p{N}’.-]*/gu) ?? [])
  assert.equal(words.length, 1536)
})

test('what names an entry for Help to open at names one that Help has', async () => {
  const unknown: string[] = []
  for await (const name of glob('apps/web/src/**/*.tsx', { cwd: ROOT })) {
    const source = await readFile(ROOT + name, 'utf8')
    for (const [, entry = ''] of source.matchAll(
      /\b(?:data-help|about)="(\w+)"/g,
    )) {
      if (!(entry in ENTRIES)) unknown.push(`${name}: ${entry}`)
    }
  }
  assert.deepEqual(unknown, [])
})
