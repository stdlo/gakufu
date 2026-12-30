// The list of changes the app shows is made from the repository's
// CHANGELOG.md, which has to keep the shape the build reads.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { readChangelog, sortedByDay, type Changelog } from '../src/changelog.ts'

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

// Commits of three days, as a history has them: a branch made on the first
// day, and merged on the third, after a change made on the second.
const HISTORY: Changelog = {
  releases: [
    {
      name: 'Unreleased',
      kinds: [
        {
          name: 'Playing',
          changes: [
            { text: 'Not committed.' },
            { text: 'On the second day.', broughtBy: 2 },
            { text: 'At first.', broughtBy: 0 },
          ],
        },
        {
          name: 'On a phone',
          changes: [{ text: 'On the branch.', broughtBy: 1 }],
        },
      ],
    },
  ],
  bringers: [
    { name: 'first00', at: 100, after: [] },
    { name: 'branch0', at: 150, after: [0] },
    { name: 'second0', at: 200, after: [0] },
    { name: 'merge00', at: 300, after: [2, 1] },
  ],
}
const dayOf = (at: number) => `Day ${Math.floor(at / 100)}`
const NOT_COMMITTED = {
  heading: undefined,
  kinds: [{ name: 'Playing', changes: [{ text: 'Not committed.' }] }],
}
const ALL_BY_DAY = [
  NOT_COMMITTED,
  {
    heading: 'Day 2',
    kinds: [
      {
        name: 'Playing',
        changes: [{ text: 'On the second day.', broughtBy: 2 }],
      },
    ],
  },
  {
    heading: 'Day 1',
    kinds: [
      { name: 'Playing', changes: [{ text: 'At first.', broughtBy: 0 }] },
      {
        name: 'On a phone',
        changes: [{ text: 'On the branch.', broughtBy: 1 }],
      },
    ],
  },
]

test('the changes are listed by day, the newest first, after those with no date', () => {
  assert.deepEqual(sortedByDay(HISTORY, dayOf), [{ sections: ALL_BY_DAY }])
})

test('each release has its own days under its name, below what no release has yet, and a day has each kind once', () => {
  const change = (text: string, broughtBy: number) => ({ text, broughtBy })
  const releases = [
    {
      name: 'Unreleased',
      kinds: [
        { name: 'Playing', changes: [change('After it, the same day.', 2)] },
      ],
    },
    {
      name: '1.0.0',
      kinds: [
        { name: 'Playing', changes: [change('Before it.', 1)] },
        { name: 'On a phone', changes: [change('Larger buttons.', 1)] },
        { name: 'Playing', changes: [change('Before it too.', 1)] },
        { name: 'Playing', changes: [change('The day before.', 0)] },
      ],
    },
  ]
  const bringers = [
    { name: 'first00', at: 100, after: [] },
    { name: 'second0', at: 200, after: [0] },
    { name: 'third00', at: 250, after: [1] },
  ]
  assert.deepEqual(sortedByDay({ releases, bringers }, dayOf), [
    {
      sections: [
        {
          heading: 'Day 2',
          kinds: [
            {
              name: 'Playing',
              changes: [change('After it, the same day.', 2)],
            },
          ],
        },
      ],
    },
    {
      release: '1.0.0',
      sections: [
        {
          heading: 'Day 2',
          kinds: [
            {
              name: 'Playing',
              changes: [change('Before it.', 1), change('Before it too.', 1)],
            },
            { name: 'On a phone', changes: [change('Larger buttons.', 1)] },
          ],
        },
        {
          heading: 'Day 1',
          kinds: [{ name: 'Playing', changes: [change('The day before.', 0)] }],
        },
      ],
    },
  ])
})

test('what came since a build is first, with a change made before it on a branch it did not have', () => {
  assert.deepEqual(
    sortedByDay(HISTORY, dayOf, { heading: 'New', lastChange: 'second0' }),
    [
      {
        sections: [
          {
            heading: 'New',
            kinds: [
              {
                name: 'On a phone',
                changes: [{ text: 'On the branch.', broughtBy: 1 }],
              },
            ],
          },
        ],
      },
      {
        sections: [
          NOT_COMMITTED,
          ALL_BY_DAY[1],
          {
            heading: 'Day 1',
            kinds: [
              {
                name: 'Playing',
                changes: [{ text: 'At first.', broughtBy: 0 }],
              },
            ],
          },
        ],
      },
    ],
  )
})

test('nothing is called new since a build that the history does not have', () => {
  assert.deepEqual(
    sortedByDay(HISTORY, dayOf, { heading: 'New', lastChange: 'unknown' }),
    [{ sections: ALL_BY_DAY }],
  )
})

test('changes with no history are under their kinds, and under the name of their release', () => {
  const kinds = [{ name: 'Playing', changes: [{ text: 'One.' }] }]
  const releases = ['Unreleased', '1.0.0'].map((name) => ({ name, kinds }))
  const sections = [{ heading: undefined, kinds }]
  assert.deepEqual(sortedByDay({ releases, bringers: [] }, dayOf), [
    { sections },
    { release: '1.0.0', sections },
  ])
})
