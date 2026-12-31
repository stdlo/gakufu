import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, type Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { onPages } from '../src/closeUp.ts'

const box = (measure: number, left: number) => ({
  measure,
  left,
  top: 100,
  right: left + 200,
  bottom: 300,
})

// Two pages, of two measures and of one.
const LAYOUT: Layout = {
  pages: [
    { width: 1000, height: 1400, measures: [box(0, 100), box(1, 300)] },
    { width: 1000, height: 1400, measures: [box(2, 100)] },
  ],
}

// A score whose measures were read as these, and the others added since.
function readAs(...recognized: (number | undefined)[]): Score {
  const score = odeToJoy()
  return {
    ...score,
    measures: score.measures.map((meta, index) => {
      const read = recognized[index]
      return read === undefined ? meta : { ...meta, recognized: read }
    }),
  }
}

test('measures that are compared are shown where they were read, those on two pages where the first of them was', () => {
  const score = readAs(0, 1, 2)
  assert.deepEqual(onPages(score, LAYOUT, [2]), {
    page: 1,
    boxes: [box(2, 100)],
    isTheirs: true,
  })
  assert.deepEqual(onPages(score, LAYOUT, [1, 2]), {
    page: 0,
    boxes: [box(1, 300)],
    isTheirs: true,
  })
})

test('a measure that was not read from the page is shown at the one before it, or at the first that was read, and is not said to be that one', () => {
  assert.deepEqual(onPages(readAs(0, 1, undefined), LAYOUT, [2]), {
    page: 0,
    boxes: [box(1, 300)],
    isTheirs: false,
  })
  assert.deepEqual(onPages(readAs(undefined, 0), LAYOUT, [0]), {
    page: 0,
    boxes: [box(0, 100)],
    isTheirs: false,
  })
  assert.equal(onPages(readAs(), LAYOUT, [0]), undefined)
})
