import type { WordsLine } from '@gakufu/song'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markText, unitsOf } from '../src/song/lineLayout.ts'

function lineOf(text: string, ...chords: [number, string][]): WordsLine {
  return {
    kind: 'words',
    text,
    chords: chords.map(([at, name]) => ({ at, name })),
  }
}

// Each unit as its letters, with what is over them in brackets before.
function written(line: WordsLine): string[] {
  return unitsOf(line).map((unit) =>
    unit
      .map(({ over, text }) => (over ? `[${markText(over)}]` : '') + text)
      .join(''),
  )
}

test('a line breaks between its words, and each chord stays over its own', () => {
  assert.deepEqual(
    written(lineOf('Paper kites above the lane', [0, 'G'], [12, 'F'])),
    ['[G]Paper', 'kites', '[F]above', 'the', 'lane'],
  )
})

test('a chord inside a word breaks no word', () => {
  assert.deepEqual(written(lineOf('Climb again', [2, 'C'], [7, 'D'])), [
    'Cl[C]imb',
    'a[D]gain',
  ])
})

test('a chord wider than its word lies over the words after it, up to the next chord', () => {
  assert.deepEqual(
    written(lineOf('a kite in a tree', [0, 'Cmaj7'], [10, 'Gsus4'])),
    ['[Cmaj7]a kite', 'in', '[Gsus4]a tree'],
  )
  assert.deepEqual(written(lineOf('a kite', [0, 'Cmaj7'], [2, 'G'])), [
    '[Cmaj7]a',
    '[G]kite',
  ])
  assert.deepEqual(written(lineOf('a kite', [0, 'Cmaj7'], [4, 'G'])), [
    '[Cmaj7]a ki[G]te',
  ])
})

test('a chord right before a word stands over it, and one with room after it by itself', () => {
  assert.deepEqual(written(lineOf('Climb again', [5, 'D'])), [
    'Climb',
    '[D]again',
  ])
  assert.deepEqual(written(lineOf('Climb      again', [6, 'D'])), [
    'Climb',
    '[D]',
    'again',
  ])
})

test('a chord after the last word stands by itself, and so do two at one place', () => {
  assert.deepEqual(written(lineOf('Climb   ', [8, 'D'])), ['Climb', '[D]'])
  assert.deepEqual(
    written({
      ...lineOf('Climb', [0, 'D']),
      over: [{ at: 0, text: 'slow' }],
    }),
    ['[D]', '[slow]Climb'],
  )
})
