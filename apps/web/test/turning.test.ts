// Where a turn of the page takes the screen.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastScreen, turnedBack, turnedOn, type Line } from '../src/turning.ts'

// Lines of one height that follow one another from under the title.
function linesOf(count: number, height: number, first = 100): Line[] {
  return Array.from({ length: count }, (_, index) => ({
    top: first + index * height,
    bottom: first + (index + 1) * height,
  }))
}

// A turn on a page that ends with its last line.
function turnedOnMusic(lines: Line[], top: number, height: number) {
  return turnedOn(lines, top, height, lines.at(-1)?.bottom ?? 0)
}

test('a turn forward puts the last whole line of the screen at its top', () => {
  // A screen 1000 high from the page's top holds the title and four lines
  // of 200, and the top of a fifth.
  const lines = linesOf(12, 200)
  assert.equal(turnedOnMusic(lines, 0, 1000), 700)
  // From there it holds five whole lines, of which the last starts at 1500.
  assert.equal(turnedOnMusic(lines, 700, 1000), 1500)
})

test('a turn back shows the line that was at the top as the last whole line', () => {
  const lines = linesOf(12, 200)
  assert.equal(turnedBack(lines, 1500, 1000), 700)
  // The first line is on the screen with it, so the title is too.
  assert.equal(turnedBack(lines, 700, 1000), 0)
})

test('the last screen ends with the last line, or with the text under it, and has the title where all of it fits', () => {
  // Lines of 200 from 100 to 2500: a screen of 1000 holds the last five.
  const lines = linesOf(12, 200)
  assert.equal(lastScreen(lines, 1000, 2500), 1500)
  assert.equal(lastScreen(lines, 1000, 2700), 1700)
  assert.equal(lastScreen(linesOf(4, 200), 1000, 900), 0)
  assert.equal(lastScreen([], 1000, 0), 0)
})

test('from the first line a turn back goes to the page’s top, and to that line first where the title would leave no room for all of it', () => {
  const lines = linesOf(4, 300)
  assert.equal(turnedBack(lines, 100, 500), 0)
  // A screen of 350 holds the first line, and not the title with it.
  assert.equal(turnedBack(lines, 400, 350), 100)
  assert.equal(turnedBack(lines, 100, 350), 0)
})

test('a screen that holds one line goes on and back by one line', () => {
  const lines = linesOf(4, 300)
  assert.equal(turnedOnMusic(lines, 400, 500), 700)
  assert.equal(turnedBack(lines, 700, 500), 400)
})

test('there is nowhere to turn to from the last line or the page’s top', () => {
  const lines = linesOf(3, 200)
  assert.equal(turnedOnMusic(lines, 0, 1000), undefined)
  assert.equal(turnedOnMusic(lines, 300, 400), undefined)
  assert.equal(turnedBack(lines, 0, 1000), undefined)
  assert.equal(turnedOnMusic([], 0, 1000), undefined)
})

test('a screen scrolled to the middle of a line turns to the next line’s start', () => {
  const lines = linesOf(6, 300)
  // From 250 the screen holds the end of the first line, the second whole,
  // and some of the third: the second goes to the top.
  assert.equal(turnedOnMusic(lines, 250, 600), 400)
  assert.equal(turnedBack(lines, 250, 600), 0)
})

test('a line higher than the screen is gone through by most of a screen', () => {
  const lines = linesOf(2, 1000)
  assert.equal(turnedOnMusic(lines, 100, 400), 440)
  assert.equal(turnedBack(lines, 440, 400), 100)
  assert.equal(turnedBack(lines, 1100, 400), 760)
})

test('text under the last line is turned through to its end, and back to the music with none of it passed over', () => {
  // The last line ends at 700, and the text under it at 2000.
  const lines = linesOf(3, 200)
  assert.equal(turnedOn(lines, 0, 1000, 2000), 500)
  assert.equal(turnedOn(lines, 500, 1000, 2000), 1000)
  assert.equal(turnedOn(lines, 1000, 1000, 2000), undefined)
  assert.equal(turnedBack(lines, 1000, 1000), 0)
  assert.equal(turnedOn(lines, 500, 400, 2000), 840)
  assert.equal(turnedOn(lines, 1580, 400, 2000), 1600)
  assert.equal(turnedBack(lines, 1600, 400), 1260)
  assert.equal(turnedBack(lines, 840, 400), 500)
})
