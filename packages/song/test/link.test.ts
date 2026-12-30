import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LinkError } from '@gakufu/core'
import { songFromLink, songToLink } from '../src/link.ts'
import { readSong } from '../src/index.ts'

const PAGE = 'https://example.com/'

const { song: SONG } = readSong(
  [
    'Title: Paper Kites',
    'Capo 2',
    'F xx3211',
    '[Verse]',
    'G           Em',
    'Paper kites “楽譜”',
    'e|---0---2---|',
    'B|---1---3---|',
  ].join('\n'),
  'paper-kites',
)

const fragment = songToLink(SONG, PAGE).slice(PAGE.length)

test('a song comes back from its link as it was, under its own id', () => {
  assert.deepEqual(songFromLink(fragment), SONG)
})

test('a song’s link is of a kind that a Gakufu from before songs were shared takes for a newer one’s', () => {
  // That one opens links of kind 1, and says to reload for any higher.
  assert.match(fragment, /^#\/shared\/2\/paper-kites\//)
})

test('a link that was cut short, changed, or made by a newer Gakufu says which', () => {
  const refused = (link: string, why: RegExp) =>
    assert.throws(
      () => songFromLink(link),
      (error) => error instanceof LinkError && why.test(error.message),
    )
  refused(fragment.slice(0, -20), /cut short/)
  refused(fragment.replace('/paper-kites/', '/other-kites/'), /changed/)
  refused(fragment.replace('/2/', '/3/'), /newer Gakufu/)
})

test('a song too long for a link is refused, with a file to be sent in its place', () => {
  // Words that do not repeat, so that they stay long however they are packed.
  let last = 7
  const line = () =>
    Array.from({ length: 12 }, () => {
      last = (last * 48_271) % 2_147_483_647
      return last.toString(36)
    }).join(' ')
  const words = Array.from({ length: 1000 }, () => `G\n${line()}`).join('\n')
  const { song } = readSong(words, 'long')
  assert.throws(
    () => songToLink(song, PAGE),
    (error) =>
      error instanceof LinkError &&
      /^Too long for a link: .* Save a copy and send the file\.$/.test(
        error.message,
      ),
  )
})
