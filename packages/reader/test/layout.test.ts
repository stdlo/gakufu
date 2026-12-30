import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, toggleLineStart } from '@gakufu/core'
import {
  layoutOf,
  measuresIn,
  withPageStarts,
  type PageRead,
} from '../src/layout.ts'

const NONE_UNEVEN = new Set<number>()
// Every note of these pages is the first of its measure, in the first
// staff of the first part.
const FIRST = { part: 0, staff: 1, start: 0 }

test('a system with a bar line between every two measures gives each measure the box between its bar lines, over all the system’s staves', () => {
  const page: PageRead = {
    width: 1000,
    height: 800,
    reading: {
      systems: [
        [
          {
            left: 100,
            top: 100,
            right: 900,
            bottom: 140,
            unit: 10,
            bar_lines: [100, 300, 500, 898],
          },
          {
            left: 100,
            top: 200,
            right: 900,
            bottom: 240,
            unit: 10,
            bar_lines: [302, 498],
          },
        ],
      ],
      measures: [
        {
          new_system: false,
          notes: [{ ...FIRST, x: 150, y: 120, probability: 0.9 }],
        },
        {
          new_system: false,
          notes: [
            { ...FIRST, x: 350, y: 120, probability: 0.92 },
            { ...FIRST, x: 400, y: 220, probability: 0.4 },
          ],
        },
        { new_system: false, notes: [] },
      ],
    },
  }
  assert.deepEqual(layoutOf([page], NONE_UNEVEN), {
    pages: [
      {
        width: 1000,
        height: 800,
        measures: [
          {
            measure: 0,
            left: 100,
            top: 70,
            right: 300,
            bottom: 270,
            confidence: 0.675,
          },
          {
            measure: 1,
            left: 300,
            top: 70,
            right: 498,
            bottom: 270,
            confidence: 0.3,
          },
          { measure: 2, left: 498, top: 70, right: 900, bottom: 270 },
        ],
      },
    ],
  })
})

test('bar lines on both sides of the thousandth pixel each end a measure', () => {
  const page: PageRead = {
    width: 2500,
    height: 800,
    reading: {
      systems: [
        [
          {
            left: 200,
            top: 100,
            right: 2300,
            bottom: 140,
            unit: 10,
            bar_lines: [700, 1250, 1800],
          },
        ],
      ],
      measures: [
        { new_system: false, notes: [{ ...FIRST, x: 300, y: 120 }] },
        { new_system: false, notes: [{ ...FIRST, x: 750, y: 120 }] },
        { new_system: false, notes: [{ ...FIRST, x: 1300, y: 120 }] },
        { new_system: false, notes: [{ ...FIRST, x: 1850, y: 120 }] },
      ],
    },
  }
  assert.deepEqual(
    layoutOf([page], NONE_UNEVEN).pages[0]?.measures.map(({ left, right }) => [
      left,
      right,
    ]),
    [
      [200, 700],
      [700, 1250],
      [1250, 1800],
      [1800, 2300],
    ],
  )
})

const TWO_SYSTEMS = [
  [{ left: 50, top: 50, right: 550, bottom: 90, unit: 10, bar_lines: [300] }],
  [{ left: 50, top: 250, right: 550, bottom: 290, unit: 10, bar_lines: [200] }],
]

test('the measures of a second system and of a second page are counted on from the first', () => {
  const first: PageRead = {
    width: 600,
    height: 400,
    reading: {
      systems: TWO_SYSTEMS,
      measures: [
        {
          new_system: false,
          notes: [{ ...FIRST, x: 100, y: 70, probability: 0.9 }],
        },
        {
          new_system: false,
          notes: [{ ...FIRST, x: 400, y: 60, probability: 0.88 }],
        },
        {
          new_system: true,
          notes: [{ ...FIRST, x: 100, y: 270, probability: 0.9 }],
        },
        {
          new_system: false,
          notes: [{ ...FIRST, x: 300, y: 270, probability: 0.9 }],
        },
      ],
    },
  }
  const second: PageRead = {
    width: 500,
    height: 300,
    reading: {
      systems: [
        [
          {
            left: 60,
            top: 100,
            right: 440,
            bottom: 140,
            unit: 10,
            bar_lines: [],
          },
        ],
      ],
      measures: [
        {
          new_system: false,
          notes: [{ ...FIRST, x: 100, y: 120, probability: 0.9 }],
        },
      ],
    },
  }
  assert.equal(measuresIn([first, second]), 5)
  assert.deepEqual(layoutOf([first, second], NONE_UNEVEN), {
    pages: [
      {
        width: 600,
        height: 400,
        measures: [
          {
            measure: 0,
            left: 50,
            top: 20,
            right: 300,
            bottom: 120,
            confidence: 0.675,
          },
          {
            measure: 1,
            left: 300,
            top: 20,
            right: 550,
            bottom: 120,
            confidence: 0.66,
          },
          {
            measure: 2,
            left: 50,
            top: 220,
            right: 200,
            bottom: 320,
            confidence: 0.675,
          },
          {
            measure: 3,
            left: 200,
            top: 220,
            right: 550,
            bottom: 320,
            confidence: 0.675,
          },
        ],
      },
      {
        width: 500,
        height: 300,
        measures: [
          {
            measure: 4,
            left: 60,
            top: 70,
            right: 440,
            bottom: 170,
            confidence: 0.675,
          },
        ],
      },
    ],
  })
})

test('a line of measures is put on the system its notes are in, when homr read nothing from the system above', () => {
  const page: PageRead = {
    width: 600,
    height: 400,
    reading: {
      systems: TWO_SYSTEMS,
      measures: [
        { new_system: false, notes: [{ ...FIRST, x: 100, y: 270 }] },
        { new_system: false, notes: [{ ...FIRST, x: 300, y: 265 }] },
      ],
    },
  }
  assert.deepEqual(layoutOf([page], NONE_UNEVEN).pages[0]?.measures, [
    { measure: 0, left: 50, top: 220, right: 200, bottom: 320 },
    { measure: 1, left: 200, top: 220, right: 550, bottom: 320 },
  ])
})

test('without a bar line for each measure, two measures part between their notes, at a bar line when one is there, and measures with no notes share the room left', () => {
  const page: PageRead = {
    width: 1000,
    height: 300,
    reading: {
      systems: [
        [
          {
            left: 0,
            top: 100,
            right: 1000,
            bottom: 140,
            unit: 10,
            bar_lines: [410],
          },
        ],
      ],
      measures: [
        {
          new_system: false,
          notes: [
            { ...FIRST, x: 100, y: 120 },
            { ...FIRST, x: 380, y: 120 },
          ],
        },
        {
          new_system: false,
          notes: [
            { ...FIRST, x: 440, y: 120 },
            { ...FIRST, x: 500, y: 120 },
          ],
        },
        { new_system: false, notes: [] },
        { new_system: false, notes: [] },
        { new_system: false, notes: [{ ...FIRST, x: 850, y: 120 }] },
        { new_system: false, notes: [{ ...FIRST, x: 950, y: 120 }] },
      ],
    },
  }
  assert.deepEqual(
    layoutOf([page], NONE_UNEVEN).pages[0]?.measures.map(
      ({ measure, left, right }) => [measure, left, right],
    ),
    [
      [0, 0, 410],
      [1, 410, 588],
      [2, 588, 675],
      [3, 675, 763],
      [4, 763, 900],
      [5, 900, 1000],
    ],
  )
})

test('a measure is as sure as its least sure note, on the app’s scale, and never more than 0.5 when it doesn’t add up', () => {
  const page: PageRead = {
    width: 1000,
    height: 300,
    reading: {
      systems: [
        [
          {
            left: 0,
            top: 100,
            right: 1000,
            bottom: 140,
            unit: 10,
            bar_lines: [200, 400, 600, 800],
          },
        ],
      ],
      measures: [
        // homr’s line, 0.8, is the app’s, 0.6.
        { new_system: false, notes: [{ ...FIRST, probability: 0.8 }] },
        { new_system: false, notes: [{ ...FIRST, probability: 0.9 }] },
        {
          new_system: false,
          notes: [
            { ...FIRST, probability: 0.9 },
            { ...FIRST, probability: 0.4 },
          ],
        },
        { new_system: false, notes: [{ ...FIRST, x: 700, y: 120 }] },
        { new_system: false, notes: [{ ...FIRST, probability: 0.84 }] },
      ],
    },
  }
  const uneven = new Set([1, 2, 3])
  assert.deepEqual(
    layoutOf([page], uneven).pages[0]?.measures.map(
      ({ confidence }) => confidence,
    ),
    [0.6, 0.5, 0.3, 0.5, 0.63],
  )
})

test('each page after the first starts with its first measure, and the lines a page has are left', () => {
  const page = (count: number): PageRead => ({
    width: 1000,
    height: 800,
    reading: {
      systems: [],
      measures: Array.from({ length: count }, () => ({
        new_system: false,
        notes: [],
      })),
    },
  })
  const score = newScore({
    id: 'id',
    title: 'Two pages',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 5,
  })
  const read = toggleLineStart(toggleLineStart(score, 1), 3)
  assert.deepEqual(
    withPageStarts(read, [page(3), page(2)]).measures.map(
      ({ starts }) => starts,
    ),
    [undefined, 'line', undefined, 'page', undefined],
  )
})
