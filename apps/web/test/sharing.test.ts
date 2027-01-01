// What is said of a link that holds a score, and what is offered for one.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EXPORTS, libraryActions, SHARE_LINK } from '../src/scoreActions.ts'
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
  const works = [SHARE_LINK, ...EXPORTS].map(({ command }) => command)
  assert.deepEqual(works, [
    'shareLink',
    'saveCopy',
    'exportMusicXml',
    'exportMidi',
    'print',
  ])
})

test('the library offers seven things for a score, the files it is made into under one and what is made of it under another', () => {
  const lines = libraryActions(['piano']).map((action) =>
    'holds' in action
      ? [action.label, ...action.holds.map(({ label }) => label)]
      : [action.label],
  )
  assert.deepEqual(lines, [
    ['Share a link'],
    ['Export…', 'Save a copy', 'Export MusicXML', 'Export MIDI', 'Export PDF'],
    ['Duplicate'],
    [
      'Turn into…',
      'Change to recorder',
      'Change to guitar',
      'Part as a new score',
      'Make a song',
    ],
    ['Add to a list…'],
    ['Select'],
    ['Delete'],
  ])
})
