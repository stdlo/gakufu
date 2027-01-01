import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chordNames,
  isTab,
  isTabAlone,
  readSentSheet,
  readSong,
  SongError,
  songText,
  type Line,
  type Song,
} from '../src/index.ts'

function linesOf(text: string): Line[] {
  return readSong(text, 'read').song.sections.flatMap(({ lines }) => lines)
}

function refusalOf(text: string): string {
  try {
    readSong(text, 'read')
  } catch (error) {
    if (error instanceof SongError) return error.message
    throw error
  }
  return 'none'
}

test('a sheet as a page has it is read whole, its riff and its words in order', () => {
  const text = [
    'Paper Kites Chords by The Tea Towels',
    'Capo: 2nd fret',
    'Key: A',
    'Tuning: D A D G B E',
    'Tempo: 96 bpm',
    'Difficulty: easy',
    '',
    '[Intro]',
    'G             C',
    'e|-----3---|-------0-|',
    'B|---0-----|---1-----|  x2',
    '   1 & 2 &   1 & 2 &',
    '',
    '[Verse 1]',
    'G         Em',
    'Paper kites above the lane',
    'C          D',
    'Pull the string and climb again',
    '',
    '[Chorus] x2',
    '| G  | C  D |',
  ].join('\n')
  assert.deepEqual(readSong(text, 'kites'), {
    song: {
      id: 'kites',
      schemaVersion: 1,
      title: 'Paper Kites',
      artist: 'The Tea Towels',
      key: { fifths: 3, mode: 'major' },
      tempo: 96,
      capo: 2,
      tuning: [38, 45, 50, 55, 59, 64],
      sections: [
        { lines: [{ kind: 'remark', text: 'Difficulty: easy' }] },
        {
          name: 'Intro',
          lines: [
            {
              kind: 'riff',
              text: [
                'G             C',
                'e|-----3---|-------0-|',
                'B|---0-----|---1-----|  x2',
                '   1 & 2 &   1 & 2 &',
              ].join('\n'),
            },
          ],
        },
        {
          name: 'Verse 1',
          lines: [
            {
              kind: 'words',
              text: 'Paper kites above the lane',
              chords: [
                { at: 0, name: 'G' },
                { at: 10, name: 'Em' },
              ],
            },
            {
              kind: 'words',
              text: 'Pull the string and climb again',
              chords: [
                { at: 0, name: 'C' },
                { at: 11, name: 'D' },
              ],
            },
          ],
        },
        {
          name: 'Chorus',
          times: 2,
          lines: [
            {
              kind: 'chords',
              text: '|   |    |',
              chords: [
                { at: 2, name: 'G' },
                { at: 6, name: 'C' },
                { at: 8, name: 'D' },
              ],
            },
          ],
        },
      ],
    },
    told: [
      { what: '“Paper Kites”, taken for the title', count: 1, line: 1 },
      { what: '“The Tea Towels”, taken for the artist', count: 1, line: 1 },
    ],
  })
})

const HILL = 'G       C\nMorning on the hill'

// The title and the artist of a text, how many lines come before its first
// chord, and what is told.
function headOf(text: string) {
  const { song, told } = readSong(text, 'read')
  const lines = song.sections.flatMap((section) => section.lines)
  const first = lines.findIndex(
    (line) => line.kind === 'words' && line.chords.length > 0,
  )
  const said = told.map(({ what, line }) => `${line}: ${what}`)
  return [song.title, song.artist, first, said]
}

test('two lines at the top are a title and an artist only right over facts, a section, or chords, and are told of', () => {
  const names = 'Paper Kites\nThe Tea Towels\n'
  const taken = [
    'Paper Kites',
    'The Tea Towels',
    0,
    [
      '1: “Paper Kites”, taken for the title',
      '2: “The Tea Towels”, taken for the artist',
    ],
  ]
  assert.deepEqual(headOf(`${names}Capo 2\n\n${HILL}`), taken)
  assert.deepEqual(headOf(`${names}Tempo 80\n\n${HILL}`), taken)
  assert.deepEqual(headOf(`${names}[Verse]\n${HILL}`), taken)
  assert.deepEqual(headOf(`${names}${HILL}`), taken)
  assert.deepEqual(headOf(`Paper Kites\nby The Tea Towels\n\n${HILL}`), taken)
  assert.deepEqual(headOf(`Paper Kites\n\n${HILL}`), [
    'Paper Kites',
    undefined,
    0,
    ['1: “Paper Kites”, taken for the title'],
  ])
})

test('a verse with no chords at the top stays words, whether its page has a title or not', () => {
  const verse = 'Paper kites above the lane\nBy the river they fall\nand rise\n'
  const two = 'Paper kites above the lane\nClimb again and fall\n'
  assert.deepEqual(headOf(`${two}\n${HILL}`), ['', undefined, 3, []])
  assert.deepEqual(headOf(`${verse}\n[Verse 2]\n${HILL}`), [
    '',
    undefined,
    3,
    [],
  ])
  const sent = readSentSheet({ ...SENT, text: `${two}\n${HILL}` }, 'sent')
  assert.equal(songText(sent.song), `${two}\n${HILL}`)
  assert.deepEqual(sent.told, [])
})

test('a page’s title and artist at the top of its text are not written twice', () => {
  const text = `Paper Kites\nThe Tea Towels\n\n${HILL}`
  const { song, told } = readSentSheet({ ...SENT, text }, 'sent')
  assert.equal(songText(song), HILL)
  assert.deepEqual(told, [])
})

test('who typed a sheet and where it is from are remarks, not words', () => {
  const { song } = readSong(`Kite\nTabbed by Ann\n\n${HILL}`, 'read')
  assert.equal(song.title, 'Kite')
  assert.equal(songText(song), `# Tabbed by Ann\n\n${HILL}`)
})

test('a chord stands over the character it is typed over, however wide that is and whatever is over it', () => {
  // A kana is as wide as two letters, and the two accents take no room.
  assert.deepEqual(linesOf('G   C D\nそらのうた'), [
    {
      kind: 'words',
      text: 'そらのうた',
      chords: [
        { at: 0, name: 'G' },
        { at: 2, name: 'C' },
        { at: 3, name: 'D' },
      ],
    },
  ])
  assert.deepEqual(linesOf('Am    E7\nЛети, мой змей'), [
    {
      kind: 'words',
      text: 'Лети, мой змей',
      chords: [
        { at: 0, name: 'Am' },
        { at: 6, name: 'E7' },
      ],
    },
  ])
  assert.deepEqual(linesOf('G   C\ne\u0301te\u0301 bleu'), [
    {
      kind: 'words',
      text: 'e\u0301te\u0301 bleu',
      chords: [
        { at: 0, name: 'G' },
        { at: 6, name: 'C' },
      ],
    },
  ])
})

test('a chord past the last word stands past it, and signs round chords and over words stay', () => {
  assert.deepEqual(linesOf('G  (Em)  C*   (hold)  D\nup we go'), [
    {
      kind: 'words',
      text: 'up we go              ',
      chords: [
        { at: 0, name: 'G' },
        { at: 3, name: 'Em', before: '(', after: ')' },
        { at: 9, name: 'C', after: '*' },
        { at: 22, name: 'D' },
      ],
      over: [{ at: 14, text: '(hold)' }],
    },
  ])
})

test('words in parentheses that a bracket touches are sung to its chord, and others are over the words of the next line', () => {
  assert.deepEqual(linesOf('(oh)[G]\nwalking home'), [
    { kind: 'words', text: '(oh)', chords: [{ at: 4, name: 'G' }] },
    { kind: 'words', text: 'walking home', chords: [] },
  ])
  assert.deepEqual(linesOf('[G]  (hold)\nwalking home'), [
    {
      kind: 'words',
      text: 'walking home',
      chords: [{ at: 0, name: 'G' }],
      over: [{ at: 5, text: '(hold)' }],
    },
  ])
})

test('a line of chords most of which are not known is one of chords, and each of those stays over the words', () => {
  assert.deepEqual(
    linesOf('am  F  G△7  h7  em\nla la la la la la\n[am]la [C]la'),
    [
      {
        kind: 'words',
        text: 'la la la la la la',
        chords: [{ at: 4, name: 'F' }],
        over: [
          { at: 0, text: 'am' },
          { at: 7, text: 'G△7' },
          { at: 12, text: 'h7' },
          { at: 16, text: 'em' },
        ],
      },
      {
        kind: 'words',
        text: 'la la',
        chords: [{ at: 3, name: 'C' }],
        over: [{ at: 0, text: 'am' }],
      },
    ],
  )
})

test('how often a line or a section is played is read from beside it or from its name', () => {
  const text = [
    'Intro (x2)',
    'G  D  x4',
    '[Chorus x3]',
    'C',
    'Over and over (2x)',
    'Bridge (softly)',
    'Am',
  ].join('\n')
  assert.deepEqual(readSong(text, 'read').song.sections, [
    {
      name: 'Intro',
      times: 2,
      lines: [
        {
          kind: 'chords',
          text: '  ',
          chords: [
            { at: 0, name: 'G' },
            { at: 2, name: 'D' },
          ],
          times: 4,
        },
      ],
    },
    {
      name: 'Chorus',
      times: 3,
      lines: [
        {
          kind: 'words',
          text: 'Over and over',
          chords: [{ at: 0, name: 'C' }],
          times: 2,
        },
      ],
    },
    {
      name: 'Bridge',
      lines: [
        { kind: 'remark', text: '(softly)' },
        { kind: 'chords', text: '', chords: [{ at: 0, name: 'Am' }] },
      ],
    },
  ])
})

test('music on the line of a section’s name is of that section', () => {
  assert.deepEqual(
    readSong('Intro: G  D\nVerse: la la', 'read').song.sections,
    [
      {
        name: 'Intro',
        lines: [
          {
            kind: 'chords',
            text: '  ',
            chords: [
              { at: 0, name: 'G' },
              { at: 2, name: 'D' },
            ],
          },
        ],
      },
      { name: 'Verse', lines: [{ kind: 'words', text: 'la la', chords: [] }] },
    ],
  )
})

test('rows of tab one blank line apart are one riff, and rows further apart two', () => {
  const row = 'e|--0--|\nB|--1--|'
  assert.deepEqual(linesOf(`${row}\n\n${row}\n\n\n${row}`), [
    { kind: 'riff', text: `${row}\n\n${row}` },
    { kind: 'blank' },
    { kind: 'riff', text: row },
  ])
})

test('the shapes a sheet gives are read, and a line with more than shapes stays as a remark', () => {
  const { song } = readSong(
    'G  320003\nAm: x02210 (let it ring)\n\nG  Am\nla la',
    'read',
  )
  assert.deepEqual(song.shapes, [
    { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
    { name: 'Am', frets: [null, 0, 2, 2, 1, 0] },
  ])
  assert.deepEqual(song.sections[0]?.lines[0], {
    kind: 'remark',
    text: 'Am: x02210 (let it ring)',
  })
})

test('a tempo counts the beats of its sheet’s time, whichever note it is given in', () => {
  const tempos = [
    ['Time: 6/8\nTempo: 60', 60],
    ['Tempo: ♩. = 60\nTime: 6/8', 60],
    ['Time: 6/8\n♩ = 90', 60],
    ['Time: 6/8\n♪ = 180 bpm', 60],
    ['Time: 4/4\nTempo: 60', 60],
    ['♩. = 60', 90],
    ['{time: 12/8}\n{tempo: 53.33}', 53.33],
  ] as const
  for (const [head, tempo] of tempos) {
    const { song } = readSong(`${head}\n\nG\nla`, 'song')
    assert.equal(song.tempo, tempo, head)
    // The line that says it is no line of the song any more.
    assert.deepEqual(
      song.sections.flatMap(({ lines }) => lines.map(({ kind }) => kind)),
      ['words'],
      head,
    )
  }
})

test('a shape past the end of the neck and a tempo of nothing stay as remarks', () => {
  const { song } = readSong(
    'Tempo: 00\nBm x-2-4-4-3-2\nD x-99-1-1-1-1\n\nG\nla',
    'read',
  )
  assert.equal(song.tempo, undefined)
  assert.deepEqual(song.shapes, [{ name: 'Bm', frets: [null, 2, 4, 4, 3, 2] }])
  assert.deepEqual(song.sections[0]?.lines.slice(0, 2), [
    { kind: 'remark', text: 'Tempo: 00' },
    { kind: 'remark', text: 'D x-99-1-1-1-1' },
  ])
})

test('a line about the song that says more than the song has a place for stays, and so does one that says another thing', () => {
  const { song } = readSong(
    'Kite\nCapo 3 for the record, 2 live\nCapo 5\n\nG\nla',
    'read',
  )
  assert.equal(song.title, 'Kite')
  assert.equal(song.capo, 3)
  assert.deepEqual(song.sections[0]?.lines.slice(0, 2), [
    { kind: 'remark', text: 'Capo 3 for the record, 2 live' },
    { kind: 'remark', text: 'Capo 5' },
  ])
})

test('a key given for the shapes over a capo is kept as it sounds, and said to be', () => {
  const { song, told } = readSong('Capo 2\nKey: G\n\nG  C  D\nla la la', 'read')
  assert.deepEqual(song.key, { fifths: 3, mode: 'major' })
  assert.deepEqual(told, [
    {
      what: 'The key, given for the shapes over the capo: it is kept as it sounds',
      count: 1,
    },
  ])
})

test('ChordPro is read with its sections, its tab, and its shapes, and what no song has is told of', () => {
  const text = [
    '{title: Paper Kites}',
    '{subtitle: The Tea Towels}',
    '{composer: A. Kettle}',
    '{key: G}',
    '{capo: 2}',
    '{meta: tempo 96}',
    '{define: Bm base-fret 2 frets x 1 3 3 2 1}',
    '{start_of_verse: Verse 1}',
    '[G]Paper [*slowly]kites a[Em]bove',
    '[C]   [D]',
    '{end_of_verse}',
    '{c: with a pick}',
    '{sot}',
    'any old tab',
    '{eot}',
    '{chorus}',
    '{new_page}',
  ].join('\n')
  assert.deepEqual(readSong(text, 'pro'), {
    song: {
      id: 'pro',
      schemaVersion: 1,
      title: 'Paper Kites',
      artist: 'The Tea Towels',
      key: { fifths: 3, mode: 'major' },
      tempo: 96,
      capo: 2,
      shapes: [{ name: 'Bm', frets: [null, 2, 4, 4, 3, 2] }],
      sections: [
        { lines: [{ kind: 'remark', text: 'Composer: A. Kettle' }] },
        {
          name: 'Verse 1',
          lines: [
            {
              kind: 'words',
              text: 'Paper kites above',
              chords: [
                { at: 0, name: 'G' },
                { at: 13, name: 'Em' },
              ],
              over: [{ at: 6, text: 'slowly' }],
            },
            {
              kind: 'chords',
              text: '   ',
              chords: [
                { at: 0, name: 'C' },
                { at: 3, name: 'D' },
              ],
            },
          ],
        },
        {
          lines: [
            { kind: 'remark', text: 'with a pick' },
            { kind: 'riff', text: 'any old tab' },
          ],
        },
        { name: 'Chorus', lines: [] },
      ],
    },
    told: [
      {
        what: '“{new_page}”, which a song has no place for',
        count: 1,
        line: 17,
      },
      {
        what: 'The key, given for the shapes over the capo: it is kept as it sounds',
        count: 1,
      },
    ],
  })
})

test('a shape that ChordPro defines with its finger numbers is read, and they are told of', () => {
  const { song, told } = readSong(
    '{define: Am base-fret 1 frets x 0 2 2 1 0 fingers 0 0 2 3 1 0}\n[Am]la',
    'pro',
  )
  assert.deepEqual(song.shapes, [{ name: 'Am', frets: [null, 0, 2, 2, 1, 0] }])
  assert.deepEqual(told, [{ what: 'Finger numbers of chord shapes', count: 1 }])
})

test('a text that is no song is refused in words', () => {
  assert.equal(
    refusalOf(' \n'),
    'No text here. Paste words with chords over them.',
  )
  assert.equal(
    refusalOf('Dear Ann,\nthe kettle is on the stove.'),
    'No chord names and no tab lines, so this is no song sheet.',
  )
  assert.equal(
    refusalOf(`G\nla\n${'x'.repeat(500_000)}`),
    'The text is too long to be one song.',
  )
})

const SENT = {
  text: 'Tempo 80\n\nG  D\nla la\n\nKey: Em',
  title: 'Paper Kites',
  artist: 'The Tea Towels',
  capo: 2,
  tuning: 'D A D G B E',
  key: 'A',
  shapes: [
    { name: 'D', written: 'xx0232', frets: [undefined, undefined, 0, 2, 3, 2] },
  ],
  strums: [
    {
      part: 'Verse',
      tempo: 92,
      division: 8,
      triplets: false,
      codes: [1, 202, 3, 101, 201, 102, 203, 7],
    },
  ],
}

test('a sheet a page sent has what the page says of it, its strum patterns too, and what its text says otherwise stays', () => {
  const song: Song = {
    id: 'sent',
    schemaVersion: 1,
    title: 'Paper Kites',
    artist: 'The Tea Towels',
    key: { fifths: 3, mode: 'major' },
    tempo: 80,
    capo: 2,
    tuning: [38, 45, 50, 55, 59, 64],
    strums: [
      {
        part: 'Verse',
        tempo: 92,
        division: 8,
        strokes: [
          'down',
          'ring',
          'downAccented',
          'up',
          'muted',
          'upMuted',
          'rest',
          { code: 7 },
        ],
      },
    ],
    shapes: [{ name: 'D', frets: [null, null, 0, 2, 3, 2] }],
    sections: [
      {
        lines: [
          {
            kind: 'words',
            text: 'la la',
            chords: [
              { at: 0, name: 'G' },
              { at: 3, name: 'D' },
            ],
          },
          { kind: 'blank' },
          { kind: 'remark', text: 'Key: Em' },
        ],
      },
    ],
  }
  assert.deepEqual(readSentSheet(SENT, 'sent'), { song, told: [] })
})

test('a tuning or a key that a page names in no known way is told of', () => {
  const { song, told } = readSentSheet(
    { ...SENT, text: 'G\nla', tuning: 'Nashville', key: 'H' },
    'sent',
  )
  assert.equal(song.tuning, undefined)
  assert.equal(song.key, undefined)
  assert.deepEqual(told, [
    { what: 'The tuning “Nashville”, which can’t be read', count: 1 },
    { what: 'The key “H”, which can’t be read', count: 1 },
  ])
})

test('a strum pattern a page has that can’t be read is told of, and the others are kept', () => {
  const [strum] = SENT.strums
  assert.ok(strum)
  const { song, told } = readSentSheet(
    { ...SENT, strums: [{ ...strum, division: 32 }, null, strum] },
    'sent',
  )
  assert.deepEqual(
    song.strums?.map(({ part }) => part),
    ['Verse'],
  )
  assert.deepEqual(told, [
    { what: 'Strum patterns that can’t be read', count: 2 },
  ])
})

test('a capo of 0 that is known of a sheet is none, whatever its text says', () => {
  const text = 'Capo 2\n\nG\nla la'
  const sheet = { ...SENT, text, tuning: '', key: '', strums: [] }
  const capoOf = (capo: number | undefined) =>
    readSentSheet({ ...sheet, capo }, 'sent').song.capo
  assert.equal(capoOf(undefined), 2)
  assert.equal(capoOf(5), 5)
  assert.equal(capoOf(0), undefined)
})

const TAB = [
  'e|---0---1---|',
  'B|---1---3---|',
  'G|---0---2---|',
  'D|---2---0---|',
  'A|---3-------|',
  'E|-----------|',
].join('\n')

test('a tab under a line that names its strings is a tab with no words', () => {
  for (const strings of [
    'E A D G B E',
    'Eb Ab Db Gb Bb Eb',
    'Tuning: D A D G B E',
    'Tuning D A D G B E',
    'Tune to D A D G B E',
    'Tune down half step: Eb Ab Db Gb Bb Eb',
  ]) {
    assert.equal(isTabAlone(`${strings}\n\n${TAB}`), true, strings)
  }
})

test('a tab with words, but no chords over them, is a tab and not one alone', () => {
  const text = `[Intro]\n${TAB}\n\n[Verse]\nPaper kites above the lane`
  assert.equal(isTab(text), true)
  assert.equal(isTabAlone(text), false)
  assert.equal(isTabAlone(`Paper Kites tab\n\n${TAB}`), true)
})

test('a tab in ChordPro is a song’s, with words or without', () => {
  assert.equal(isTabAlone(`{title: Paper Kites}\n{sot}\n${TAB}\n{eot}`), false)
})

test('the names of the strings over words are chords, so a tab under them is part of a song', () => {
  const text = `[Verse]\nE A D G B E\nla la la la la la\n\n${TAB}`
  assert.equal(isTab(text), false)
  assert.deepEqual(chordNames(readSong(text, 'song').song), [
    ...['E', 'A', 'D', 'G', 'B'],
  ])
})

test('a tab longer than any song is still told from one', () => {
  const system = TAB.replaceAll('|\n', `|${'-'.repeat(65)}|\n`)
  const long = Array.from({ length: 130 }, () => system).join('\n\n')
  assert.equal(isTabAlone(long), true)
  assert.throws(() => readSong(long, 'long'), SongError)
})
