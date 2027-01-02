import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newSong,
  placeInText,
  readSong,
  SongError,
  songText,
  withText,
  type Line,
  type Section,
} from '../src/index.ts'
import { paperKites } from './songs.ts'

function sectionsRead(text: string): Section[] {
  return withText(paperKites(), text).song.sections
}

test('a song is one text as people type it, and the text is the same song again', () => {
  const song = paperKites()
  const text = [
    '[Intro]',
    'G',
    'e|-----3---|',
    'B|---0-----|',
    '',
    '[Verse 1]',
    '# softly',
    'G           F',
    'Paper kites above the lane',
    '',
    'slow  (F/A) D*',
    'Climb again  x2',
    '',
    '[Chorus] x2',
    '| F | C (hold) |',
    '',
    '[Verse 1]',
  ].join('\n')
  assert.equal(songText(song), text)
  assert.deepEqual(withText(song, text), { song, told: [] })
})

// Each reads as something else when it is typed plainly.
const HARD_LINES: [string, Line[], string][] = [
  [
    'chords closer together than their names are wide',
    [
      {
        kind: 'words',
        text: 'away',
        chords: [
          { at: 0, name: 'Gmaj7' },
          { at: 1, name: 'C' },
        ],
      },
    ],
    '[Gmaj7]a[C]way',
  ],
  [
    'words as wide as two letters each',
    [
      {
        kind: 'words',
        text: 'そらのうた',
        chords: [{ at: 2, name: 'C' }],
      },
    ],
    'そら[C]のうた',
  ],
  [
    'words that look like chords',
    [{ kind: 'words', text: 'Am G', chords: [] }],
    '{words: Am G}',
  ],
  [
    'words with a bracket and a backslash of their own',
    [{ kind: 'words', text: '[G] \\ up', chords: [{ at: 3, name: 'C' }] }],
    '{words: \\[G\\][C] \\\\ up}',
  ],
  [
    'words that name a section',
    [{ kind: 'words', text: 'Chorus', chords: [{ at: 0, name: 'G' }] }],
    '[G]Chorus',
  ],
  [
    'a line of chords over words of another line',
    [
      { kind: 'chords', text: '', chords: [{ at: 0, name: 'G' }] },
      { kind: 'words', text: 'la la', chords: [] },
    ],
    'G\n{words: la la}',
  ],
  [
    'a riff that has no strings',
    [{ kind: 'riff', text: 'tap the body' }],
    '{start_of_tab}\ntap the body\n{end_of_tab}',
  ],
  [
    'two riffs a blank line apart',
    [
      { kind: 'riff', text: 'e|--0--|\nB|--1--|' },
      { kind: 'blank' },
      { kind: 'riff', text: 'e|--3--|\nB|--0--|' },
    ],
    'e|--0--|\nB|--1--|\n\n{start_of_tab}\ne|--3--|\nB|--0--|\n{end_of_tab}',
  ],
]

for (const [what, lines, text] of HARD_LINES) {
  test(`${what} are written so that they read back`, () => {
    const song = { ...paperKites(), sections: [{ lines }] }
    assert.equal(songText(song), text)
    assert.deepEqual(withText(song, text).song, song)
  })
}

test('a line of a song is found in its text with the chords over it, in a first section with no name too', () => {
  const song = readSong(
    'G   Em\nla  la\n\n[Chorus]\nF\nHigher\nHigher still',
    'song',
  ).song
  const text = songText(song)
  const written = (section: number, line: number) => {
    const { start, end } = placeInText(song, { section, line })
    return text.slice(start, end)
  }
  assert.equal(written(0, 0), 'G   Em\nla  la')
  assert.equal(written(1, 0), 'F\nHigher')
  assert.equal(written(1, 1), 'Higher still')
})

test('a section with no name or with one that no section has is written so that it reads back', () => {
  const words: Line[] = [{ kind: 'words', text: 'la la', chords: [] }]
  const sections: Section[] = [
    { name: 'Am', times: 3, lines: words },
    { lines: words },
    { name: 'Verse x2', lines: words },
  ]
  const text = [
    '{section x3: Am}',
    'la la',
    '',
    '{section}',
    'la la',
    '',
    '{section: Verse x2}',
    'la la',
  ].join('\n')
  assert.equal(songText({ sections }), text)
  assert.deepEqual(sectionsRead(text), sections)
})

test('a change to the text changes the sections and nothing else of the song', () => {
  const song = paperKites()
  const { song: edited, told } = withText(
    song,
    '[Bridge]\nF\nup\n{capo: 5}\nCapo 5',
  )
  assert.deepEqual(edited, {
    ...song,
    sections: [
      {
        name: 'Bridge',
        lines: [
          { kind: 'words', text: 'up', chords: [{ at: 0, name: 'F' }] },
          { kind: 'remark', text: 'Capo 5' },
        ],
      },
    ],
  })
  assert.deepEqual(told, [
    { what: '“{capo: 5}”, which a song has no place for', count: 1, line: 4 },
  ])
})

test('a text with no section left is a song with none', () => {
  assert.deepEqual(sectionsRead('\n{section}\n'), [])
})

test('a line longer than any of a song is refused, and named', () => {
  assert.throws(
    () => sectionsRead(`G\n${'la '.repeat(700)}la`),
    new SongError('Line 2 is too long to be a song’s.'),
  )
})

test('the first text of a song is read as a sheet, and what the song has already stays', () => {
  const begun = { ...newSong('begun'), title: 'Small Hours' }
  const { song, told } = withText(
    begun,
    [
      '{title: Late Hours}',
      '{artist: The Attic}',
      'Capo 3',
      '{define: G frets 3 2 0 0 0 3}',
      '',
      '[Verse]',
      'G',
      'The clock is slow',
    ].join('\n'),
  )
  assert.deepEqual(song, {
    ...begun,
    artist: 'The Attic',
    capo: 3,
    shapes: [{ name: 'G', frets: [3, 2, 0, 0, 0, 3] }],
    sections: [
      { lines: [{ kind: 'remark', text: 'Title: Late Hours' }] },
      {
        name: 'Verse',
        lines: [
          {
            kind: 'words',
            text: 'The clock is slow',
            chords: [{ at: 0, name: 'G' }],
          },
        ],
      },
    ],
  })
  assert.deepEqual(told, [])
})
