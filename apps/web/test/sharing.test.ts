// What is said of a link that holds a score, and what is offered for one.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Instrument } from '@gakufu/core'
import { pieceItems } from '../src/pieceItems.ts'
import { SCORE_COPIES, turnsOfScore } from '../src/scoreActions.ts'
import { aboutLink } from '../src/sharing.ts'

// A link of so many characters on a page.
function link(page: string, length = 700): string {
  return `${page}#/shared/`.padEnd(length, 'a')
}

test('a link’s length is said, with the apps that do not take it', () => {
  const page = 'https://example.com/gakufu/'
  for (const [length, about] of [
    [2000, '2,000 characters.'],
    [2001, '2,001 characters. That is too long for a message on Discord.'],
    [8192, '8,192 characters. That is too long for a message on Discord.'],
    [8193, '8,193 characters. Discord and Outlook do not take one that long.'],
  ] as const) {
    assert.equal(aboutLink(link(page, length)), about)
  }
})

test('a link to this computer or this network says that it opens nowhere else', () => {
  const COMPUTER = '700 characters. It opens only on this computer.'
  const NETWORK = '700 characters. It opens only on this network.'
  const ANYWHERE = '700 characters.'
  for (const [host, about] of [
    ['localhost:5173', COMPUTER],
    ['127.0.0.1:4173', COMPUTER],
    ['[::1]', COMPUTER],
    ['192.168.1.20:8080', NETWORK],
    ['10.0.0.4', NETWORK],
    ['172.16.0.4', NETWORK],
    ['172.31.0.4', NETWORK],
    ['[fd00::1]', NETWORK],
    ['studio.local', NETWORK],
    ['studio', NETWORK],
    ['172.32.0.4', ANYWHERE],
    ['11.0.0.4', ANYWHERE],
    ['10.example.com', ANYWHERE],
    ['example.com', ANYWHERE],
  ] as const) {
    assert.equal(aboutLink(link(`http://${host}/`)), about, host)
  }
})

// A link's id can be that of a score of whoever opens it, and what works by
// an id would then change that one.
test('nothing offered for a score from a link works on the library', () => {
  const works = SCORE_COPIES.map(({ command }) => command)
  assert.deepEqual(works, ['saveCopy', 'exportMusicXml', 'exportMidi', 'print'])
})

test('a score of one part is turned into one for each other instrument, and one of several is not', () => {
  const of = (instruments: Instrument[]) =>
    turnsOfScore(instruments).map(({ label }) => label)
  assert.deepEqual(of(['piano']), [
    'A recorder score',
    'A guitar score',
    'A one-part score',
    'A song',
  ])
  assert.deepEqual(of(['recorder', 'piano']), ['A one-part score', 'A song'])
})

test('a whole piece is shared, saved, turned into something else, and duplicated, and what it has none of is left out', () => {
  const run = () => undefined
  const some = [{ label: 'PDF', run }]
  const names = (of: Parameters<typeof pieceItems>[0]) =>
    pieceItems(of).map(({ label }) => label)
  assert.deepEqual(
    names({ share: run, copies: some, turns: some, duplicate: run }),
    ['Share', 'Save a copy as…', 'Turn into…', 'Duplicate'],
  )
  assert.deepEqual(names({ copies: some, turns: [] }), ['Save a copy as…'])
})
