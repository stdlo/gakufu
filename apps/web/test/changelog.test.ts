// The list of changes the app shows is read from the repository's
// CHANGELOG.md, which has to keep the shape the app reads.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { readChangelog } from '../src/changelog.ts'

const FILE = new URL('../../../CHANGELOG.md', import.meta.url)

test('a changelog is read as releases, each with its kinds of change, in the order of the file', () => {
  const read = readChangelog(
    [
      '# Changelog',
      '',
      'One line a change.',
      '',
      '## Unreleased',
      '',
      '### Playing',
      '',
      '- `Space` plays.',
      '- A slower speed.',
      '',
      '### On a phone',
      '',
      '- Larger buttons.',
      '',
      '## 0.1.0',
      '',
      '- The first one.',
    ].join('\n'),
  )
  assert.deepEqual(read, [
    {
      name: 'Unreleased',
      kinds: [
        { name: 'Playing', changes: ['`Space` plays.', 'A slower speed.'] },
        { name: 'On a phone', changes: ['Larger buttons.'] },
      ],
    },
    { name: '0.1.0', kinds: [{ name: '', changes: ['The first one.'] }] },
  ])
})

test('every line of CHANGELOG.md is a heading or a change under a kind of change', async () => {
  const lines = (await readFile(FILE, 'utf8')).split('\n')
  const first = lines.indexOf('## Unreleased')
  assert.notEqual(first, -1)
  assert.deepEqual(
    lines
      .slice(first)
      .filter((line) => line !== '' && !/^(##|###|-) \S/.test(line)),
    [],
  )
  // No change is left out of what the app shows, and none stands outside
  // a kind.
  const kinds = readChangelog(lines.join('\n')).flatMap(
    (release) => release.kinds,
  )
  assert.equal(
    kinds.reduce((count, kind) => count + kind.changes.length, 0),
    lines.filter((line) => line.startsWith('- ')).length,
  )
  assert.deepEqual(
    kinds.filter((kind) => kind.name === ''),
    [],
  )
})
