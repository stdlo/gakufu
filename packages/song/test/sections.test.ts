import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  readSong,
  remarksAside,
  sectionsPlayed,
  type Line,
} from '../src/index.ts'

test('a section that is only named plays the last one written with its name, or else with one that means it', () => {
  const lines: Line[] = [{ kind: 'words', text: 'la', chords: [] }]
  const chorus = { name: 'Chorus', lines }
  const second = { name: 'Chorus 2', lines }
  const sections = [
    chorus,
    second,
    { name: 'Chorus', lines: [] },
    { name: 'chorus 3', lines: [] },
    { name: 'Bridge', lines: [] },
  ]
  const played = sectionsPlayed({ sections })
  assert.equal(played[1], second)
  assert.equal(played[2], chorus)
  assert.equal(played[3], second)
  assert.equal(played[4], sections[4])
})

test('many sections with long names are told apart at once', () => {
  const lines: Line[] = [{ kind: 'words', text: 'la', chords: [] }]
  const sections = Array.from({ length: 1000 }, (_, index) => ({
    name: `${'1.'.repeat(95)}a${String.fromCodePoint(0x4e00 + index)}`,
    lines: index < 500 ? lines : [],
  }))
  const from = performance.now()
  assert.deepEqual(sectionsPlayed({ sections }), sections)
  // Each took a look at every one before it, for half a minute in all.
  assert.ok(performance.now() - from < 5000)
})

// What stands before and after a song, and how many of its lines it takes.
function asideOf(text: string) {
  const { song } = readSong(text, 'read')
  const { howToPlay, ofSheet, lines } = remarksAside(song)
  const left = song.sections
    .flatMap((section) => section.lines)
    .filter((line) => !lines.has(line) && line.kind !== 'blank')
    .map((line) => ('text' in line ? line.text : ''))
  return { howToPlay, ofSheet, left }
}

test('what is said before a song goes over it where it says how to play, and else under it', () => {
  assert.deepEqual(
    asideOf(
      [
        'Paper Kites',
        '',
        'Hi all, my first one here!',
        'Tabbed by a_neighbour',
        'https://example.com/kites',
        'Let the last chord ring, and',
        'mute the others with the palm.',
        '',
        '[Verse]',
        'G        D',
        'Paper kites',
      ].join('\n'),
    ),
    {
      howToPlay: [
        'Let the last chord ring, and',
        'mute the others with the palm.',
      ],
      ofSheet: [
        'Hi all, my first one here!',
        'Tabbed by a_neighbour',
        'https://example.com/kites',
      ],
      left: ['Paper kites'],
    },
  )
})

test('what is said after a song goes under it, and what is said in a section stays there', () => {
  assert.deepEqual(
    asideOf(
      [
        '[Verse]',
        '# softly, with the thumb',
        'G        D',
        'Paper kites',
        '# once more, louder',
        'C',
        'Tied to a chair',
        'Tied to a chair',
        '# let it ring',
        '',
        'Corrections are welcome',
        'www.example.com',
      ].join('\n'),
    ),
    {
      howToPlay: [],
      ofSheet: ['Corrections are welcome', 'www.example.com'],
      left: [
        'softly, with the thumb',
        'Paper kites',
        'once more, louder',
        'Tied to a chair',
        'Tied to a chair',
        'let it ring',
      ],
    },
  )
})

test('words with no chord over them stay in the song where they may be sung', () => {
  const { howToPlay, ofSheet, left } = asideOf(
    'Kites\n\nHold the string and count\nG\nPaper kites\n\nNobody is there',
  )
  assert.deepEqual({ howToPlay, ofSheet }, { howToPlay: [], ofSheet: [] })
  assert.deepEqual(left, [
    'Hold the string and count',
    'Paper kites',
    'Nobody is there',
  ])
})
