import assert from 'node:assert/strict'
import { test } from 'node:test'
import { screensFor, type Screen } from '../src/screens.ts'

const UPRIGHT = { width: 820, height: 1180 }
const ON_ITS_SIDE = { width: 1180, height: 820 }
const PHONE = { width: 390, height: 844 }
const PHONE_ON_ITS_SIDE = { width: 844, height: 390 }
const A4 = 1.414

function partsOn(screens: Screen[]): number[][] {
  return screens.map((screen) => screen.map(({ part }) => part))
}

test('an upright tablet has a whole page on each screen, as large as it goes', () => {
  const screens = screensFor([A4, A4, A4], UPRIGHT)
  assert.deepEqual(partsOn(screens), [[0], [1], [2]])
  const [placed] = screens[0] ?? []
  assert.equal(Math.round(placed?.width ?? 0), 820)
  assert.equal(Math.round(placed?.height ?? 0), 1159)
})

test('a tablet on its side has two pages side by side', () => {
  const screens = screensFor([A4, A4, A4], ON_ITS_SIDE)
  assert.deepEqual(partsOn(screens), [[0, 1], [2]])
  const [left, right] = screens[0] ?? []
  assert.equal(Math.round(left?.width ?? 0), 580)
  assert.equal(left?.top, right?.top)
  assert.ok((right?.left ?? 0) > (left?.left ?? 0) + 580)
})

test('a tablet on its side has two pages side by side under the bars of a browser and of a list', () => {
  const screens = screensFor([A4, A4, A4], { width: 1180, height: 645 })
  assert.deepEqual(partsOn(screens), [[0, 1], [2]])
})

test('one page alone on a tablet on its side stands whole in the middle', () => {
  const [screen, ...others] = screensFor([A4], ON_ITS_SIDE)
  assert.deepEqual(others, [])
  assert.equal(Math.round(screen?.[0]?.left ?? 0), 300)
})

test('a piece of two short parts is on one screen, one under the other', () => {
  const [screen, ...others] = screensFor([0.6, 0.5], UPRIGHT)
  assert.deepEqual(others, [])
  assert.equal(screen?.[0]?.width, 820)
  assert.equal(
    Math.round((screen?.[1]?.top ?? 0) - (screen?.[0]?.top ?? 0)),
    492,
  )
})

test('a short piece is made a little smaller to need no turn', () => {
  const screens = screensFor([0.45, 0.45], ON_ITS_SIDE)
  assert.equal(screens.length, 1)
  assert.ok((screens[0]?.[0]?.width ?? 0) > 850)
})

test('a phone has a page as wide as it is', () => {
  const screens = screensFor([A4, A4], PHONE)
  assert.deepEqual(partsOn(screens), [[0], [1]])
  assert.equal(screens[0]?.[0]?.width, 390)
})

test('a phone on its side has a page in steps, each with some of the last', () => {
  const screens = screensFor([A4], PHONE_ON_ITS_SIDE)
  const shares = screens.map(([placed]) => [
    Number(placed?.from.toFixed(2)),
    Number(placed?.to.toFixed(2)),
  ])
  assert.deepEqual(shares, [
    [0, 0.33],
    [0.28, 0.6],
    [0.56, 0.88],
    [0.67, 1],
  ])
})

test('a piece of nothing has no screens', () => {
  assert.deepEqual(screensFor([], UPRIGHT), [])
})
