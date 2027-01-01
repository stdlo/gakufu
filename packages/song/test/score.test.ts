import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  midiNumber,
  newScore,
  scoreFromFile,
  scoreToFile,
  setMeasureMeta,
  staffMeasureAt,
  type Event,
  type Score,
} from '@gakufu/core'
import { withSlashChords } from '@gakufu/theory'
import {
  readSong,
  SongError,
  songText,
  type Line,
  type Song,
} from '../src/index.ts'
import { playSong } from '../src/play.ts'
import {
  leadSheetFromSong,
  scoreFromRiff,
  songFromScore,
} from '../src/score/index.ts'

function songOf(text: string): Song {
  return readSong(text, 'song').song
}

function eventsAt(score: Score, measure: number, voice = 0): Event[] {
  const at = { part: 0, staff: 0, measure }
  return staffMeasureAt(score, at).voices[voice]?.events ?? []
}

// Each event of a measure as its length, its chord name, and its words.
function writtenAt(score: Score, measure: number): string[] {
  return eventsAt(score, measure).map(
    ({ duration, notes, chordSymbol = '-', lyrics = [] }) =>
      [
        notes.length > 0 ? 'note' : 'rest',
        duration.base,
        chordSymbol,
        ...lyrics.map(({ text }) => text),
      ].join(' '),
  )
}

function whatIn(items: { what: string }[]): string[] {
  return items.map(({ what }) => what)
}

const KITES = [
  'Paper Kites',
  'Capo 2',
  'Key: A',
  '',
  '[Verse]',
  'G           D',
  'Paper kites above',
  '[Chorus]',
  '# loud',
  '| C  G | D |  x2',
  '[Verse]',
].join('\n')

test('a song is a lead sheet with its words and chord names over rests, and a rehearsal mark at each section', () => {
  const { score, report } = leadSheetFromSong(songOf(KITES), 'lead')
  assert.equal(score.title, 'Paper Kites')
  assert.equal(score.parts[0]?.capo, 2)
  assert.deepEqual(
    score.measures.map(({ rehearsal = '-' }) => rehearsal),
    ['Verse', '-', 'Chorus', '-', '-', '-', 'Verse', '-'],
  )
  assert.deepEqual(score.measures[0]?.key, { fifths: 3, mode: 'major' })
  assert.deepEqual(writtenAt(score, 0), [
    'rest half G Paper',
    'rest half - kites',
  ])
  assert.deepEqual(writtenAt(score, 1), ['rest whole D above'])
  assert.deepEqual(writtenAt(score, 2), ['rest half C', 'rest half G'])
  assert.deepEqual(writtenAt(score, 4), ['rest half C', 'rest half G'])
  // The verse that is only named is played as it was before.
  assert.deepEqual(writtenAt(score, 7), ['rest whole D above'])
  assert.deepEqual(whatIn(report.items), ['Remarks'])
  assert.deepEqual(scoreFromFile(scoreToFile(score), 'lead'), score)
})

test('a section named again in another way is written out again, and a verse of another number is not', () => {
  const measuresOf = (name: string) => {
    const song = songOf(
      `[Verse 1]\nG  D\nla la\n[Chorus]\nC\nla\n${name}\n[End]\nD`,
    )
    return leadSheetFromSong(song, 'lead').score.measures.length
  }
  const ways = [
    '[Chorus]',
    '[CHORUS]',
    '[Chorus 1]',
    'Repeat Chorus',
    '(Repeat chorus)',
  ]
  assert.deepEqual(ways.map(measuresOf), [5, 5, 5, 5, 5])
  assert.equal(measuresOf('[VERSE 1]'), 6)
  assert.equal(measuresOf('[Verse 2]'), 4)
})

test('a song whose repeats make it far longer than any score is refused before they are written out', () => {
  const line: Line = { kind: 'words', text: 'la la', chords: [], times: 99 }
  const verse = { name: 'Verse', times: 99 }
  const song: Song = {
    ...songOf('G\nla'),
    sections: [
      { ...verse, lines: Array.from({ length: 1000 }, () => line) },
      ...Array.from({ length: 999 }, () => ({ ...verse, lines: [] })),
    ],
  }
  assert.throws(
    () => leadSheetFromSong(song, 'lead'),
    new SongError('With its repeats written out, this is too long.'),
  )
})

test('words in letters with no spaces between them are sung to the chords they stand under', () => {
  const { score } = leadSheetFromSong(songOf('[G]そら[C]のうた'), 'lead')
  assert.deepEqual(writtenAt(score, 0), ['rest whole G そら'])
  assert.deepEqual(writtenAt(score, 1), ['rest whole C のうた'])
})

test('slashes in the rhythm of the song’s pattern stand under the empty melody', () => {
  const song: Song = {
    ...songOf('G  D\nla la'),
    strums: [
      {
        part: '',
        tempo: 90,
        division: 8,
        strokes: [
          'down',
          'ring',
          'downAccented',
          'up',
          'ring',
          'up',
          'downMuted',
          'up',
        ],
      },
    ],
  }
  const { score, report } = leadSheetFromSong(song, 'lead')
  assert.equal(score.measures[0]?.tempo, 90)
  assert.deepEqual(writtenAt(score, 0), ['rest whole G la'])
  assert.deepEqual(
    eventsAt(score, 0, 1).map((event) => {
      const { duration, slash, slashTied, hidden, articulations } = event
      if (hidden) return `${duration.base} left empty`
      return [
        duration.base,
        slash,
        ...(slashTied ? ['tied'] : []),
        ...(articulations ?? []),
      ].join(' ')
    }),
    [
      'quarter rhythm',
      'eighth rhythm accent',
      'eighth rhythm tied',
      'eighth rhythm',
      'eighth rhythm',
      'eighth left empty',
      'eighth rhythm',
    ],
  )
  assert.deepEqual(whatIn(report.items), [
    'Strums on damped strings, left silent',
    'Which way each strum goes, down or up',
  ])
  assert.deepEqual(scoreFromFile(scoreToFile(score), 'lead'), score)
})

// The lead sheet of a text whose chords are struck once in each measure.
function strummedOnce(...lines: string[]) {
  const song = songOf(lines.join('\n'))
  const strokes = ['down', 'ring', 'ring', 'ring'] as const
  const strums = [{ part: '', division: 4 as const, strokes: [...strokes] }]
  return leadSheetFromSong({ ...song, strums }, 'lead')
}

// What the slash of each measure is played as, by "string/fret".
function heldIn(score: Score): string[] {
  return withSlashChords(score).measures.map((_, measure) =>
    (eventsAt(withSlashChords(score), measure, 1)[0]?.notes ?? [])
      .map(({ string, fret }) => `${string}/${fret}`)
      .join(' '),
  )
}

const G = '6/3 5/2 4/0 3/0 2/0 1/3'
const C = '5/3 4/2 3/0 2/1 1/0'
const A = '5/0 4/2 3/2 2/2 1/0'

test('the slashes sound as the usual shapes of the chords, over a capo and on strings tuned down too', () => {
  const over = strummedOnce('Capo 2', '', 'G  C').score
  assert.deepEqual(heldIn(over), [G, C])
  const drop = strummedOnce('Tuning: D A D G B E', '', 'D  A').score
  assert.deepEqual(heldIn(drop), ['6/0 5/0 4/0 3/2 2/3 1/2', A])
})

test('the report names each chord shape of the song that is another than its slash plays', () => {
  const { score, report } = strummedOnce(
    'G 320033',
    'C x32010',
    '',
    'G  C  Dadd4  Eadd4',
  )
  assert.deepEqual(heldIn(score), [G, C, '', ''])
  assert.deepEqual(whatIn(report.items), [
    'Which way each strum goes, down or up',
    'The song’s own chord shapes, played in the usual ones: G',
    'Chords with no known shape, silent: Dadd4, Eadd4',
  ])
})

test('no shapes are looked for on more than six strings, and the report says their chords are silent', () => {
  const song = songOf('C13  G')
  const strums = [
    { part: '', division: 4 as const, strokes: ['down' as const] },
  ]
  const tuning = [40, 40, 45, 45, 50, 50, 55, 55, 59, 59, 64, 64]
  const twelve = leadSheetFromSong({ ...song, strums, tuning }, 'lead')
  assert.deepEqual(heldIn(twelve.score), ['', ''])
  assert.deepEqual(whatIn(twelve.report.items), [
    'Which way each strum goes, down or up',
    'Chords with no known shape, silent: C13, G',
  ])
})

test('a song and its score are as fast, and the song made of that one has the tempo it had', () => {
  const inEighths = { beats: 6, beatType: 8 }
  const song = { ...songOf('G  D\nla la'), time: inEighths, tempo: 60 }
  const { score } = leadSheetFromSong(song, 'lead')
  assert.equal(score.measures[0]?.tempo, 90)
  assert.equal(songFromScore(score, 'song').song.tempo, 60)

  // Eighty quarters in 6/8 are fifty-three beats and a third.
  const eighty = setMeasureMeta(score, 0, { tempo: 80 })
  const back = leadSheetFromSong(songFromScore(eighty, 'song').song, 'lead')
  assert.equal(back.score.measures[0]?.tempo, 80)
})

test('a tempo that is too fast for a song is the fastest one has', () => {
  const song = { ...songOf('G\nla'), time: { beats: 3, beatType: 8 } }
  const { score } = leadSheetFromSong(song, 'lead')
  const fast = setMeasureMeta(score, 0, { tempo: 900 })
  assert.equal(songFromScore(fast, 'song').song.tempo, 1000)
})

test('each section of a lead sheet has the tempo that the song is played at there', () => {
  const song: Song = {
    ...songOf('[Verse]\nG\nla\n[Chorus]\nC\nla\n[Verse]\nG\nla'),
    tempo: 60,
    strums: [
      { part: 'Verse', division: 4, strokes: ['down'] },
      { part: 'Chorus', tempo: 120, division: 4, strokes: ['down'] },
    ],
  }
  const { score } = leadSheetFromSong(song, 'lead')
  assert.deepEqual(
    score.measures.map(({ tempo }) => tempo),
    [60, 120, 60],
  )
  // A measure each, of four quarter notes.
  assert.deepEqual(
    playSong(song).chords.map(({ start, end }) => end - start),
    [4, 2, 4],
  )
})

test('a song with more strums than a score holds is refused before they are written', () => {
  const song: Song = {
    ...songOf('| G |'),
    time: { beats: 64, beatType: 1 },
    strums: [{ part: '', division: 16, strokes: ['down'] }],
  }
  assert.throws(
    () => leadSheetFromSong(song, 'lead'),
    new SongError('The song has too many strums for a score.'),
  )
})

test('no slash stands under “N.C.”', () => {
  const { score } = strummedOnce('[N.C.]so [C]long')
  assert.deepEqual(
    [0, 1].map((measure) => eventsAt(score, measure, 1)[0]?.slash),
    [undefined, 'rhythm'],
  )
})

test('a song of riffs alone makes no lead sheet, and one of its riffs a score of its own', () => {
  const song: Song = {
    ...songOf(
      [
        'Paper Kites',
        'Capo 2',
        'Tuning: D A D G B E',
        '',
        '[Intro]',
        'e|-0-------3---|',
        'B|-----1-------|',
        'G|-------------|',
        'D|-------------|',
        'A|-------------|',
        'E|-0-----------|',
      ].join('\n'),
    ),
  }
  assert.throws(
    () => leadSheetFromSong(song, 'lead'),
    new SongError('No words and no chords to write.'),
  )
  const { score } = scoreFromRiff(song, { section: 0, line: 0 }, 'riff')
  assert.equal(score.title, 'Paper Kites: Intro')
  assert.equal(score.parts[0]?.capo, 2)
  assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
  // The open strings over the capo: a low E and, on top, an F sharp.
  assert.deepEqual(
    eventsAt(score, 0)[0]?.notes.map(
      ({ step, alter, octave }) => `${step}${alter} ${octave}`,
    ),
    ['E0 2', 'F1 4'],
  )
  assert.throws(
    () => scoreFromRiff(song, { section: 0, line: 1 }, 'riff'),
    new SongError('No riff of tab at this place of the song.'),
  )
})

// What a riff alone is in a score: each note as "string/fret", counted once
// where it is tied.
function riffNotes(...lines: string[]): string[] {
  const song = songOf(['[Intro]', ...lines, '[Verse]', 'G', 'la'].join('\n'))
  const { score } = scoreFromRiff(song, { section: 0, line: 0 }, 'riff')
  return score.measures.flatMap((_, measure) =>
    eventsAt(score, measure).flatMap(({ notes }) =>
      notes
        .filter(({ tieToNext }) => !tieToNext)
        .map(({ string, fret }) => `${string}/${fret}`),
    ),
  )
}

test('a riff on a few strings is a score of those by their names, and one that names none is refused', () => {
  assert.deepEqual(
    riffNotes('Am', 'B|--1-----|', 'G|-----2--|', '', 'G|--0--4--|'),
    ['2/1', '3/2', '3/0', '3/4'],
  )
  // Alone, four and five strings are read as a bass's.
  assert.deepEqual(
    riffNotes('e|---0---|', 'B|---1---|', 'G|---2---|', 'D|---3---|'),
    ['4/3', '3/2', '2/1', '1/0'],
  )
  assert.deepEqual(
    riffNotes('B|--0--|', 'G|--0--|', 'D|--0--|', 'A|--0--|', 'E|--3--|'),
    ['6/3', '5/0', '4/0', '3/0', '2/0'],
  )
  assert.deepEqual(riffNotes('E|--0--3--|'), ['6/0', '6/3'])
  assert.deepEqual(riffNotes('e|--0--3--|'), ['1/0', '1/3'])
  assert.throws(
    () => riffNotes('|--0--3--|', '|--1--1--|'),
    new SongError(
      'This riff has too few strings, and no names that say which.',
    ),
  )
})

test('a riff on four strings sounds where the song’s own strings do, by names with sharps or flats', () => {
  const song = songOf(
    [
      'Tuning: Eb Ab Db Gb Bb Eb',
      '',
      '[Intro]',
      'Eb|--0--|',
      'Bb|--0--|',
      'F#|--0--|',
      'C#|--0--|',
    ].join('\n'),
  )
  const { score } = scoreFromRiff(song, { section: 0, line: 0 }, 'riff')
  assert.deepEqual(score.parts[0]?.tuning, [39, 44, 49, 54, 58, 63])
  assert.deepEqual(
    eventsAt(score, 0).flatMap(({ notes }) => notes.map(midiNumber)),
    [49, 54, 58, 63],
  )
})

test('the chords over a riff are in the lead sheet, and its tab is told of', () => {
  const song = songOf(
    '[Intro]\nAm    C\ne|--0--3--|\nB|--1--1--|\n[Verse]\nG\nla',
  )
  const { score, report } = leadSheetFromSong(song, 'lead')
  assert.deepEqual(
    [0, 1, 2].map((measure) => writtenAt(score, measure)),
    [['rest whole Am'], ['rest whole C'], ['rest whole G la']],
  )
  assert.deepEqual(whatIn(report.items), [
    'Riffs of tab, each of which can be made a score of its own',
  ])
})

const QUARTER = { base: 'quarter', dots: 0 } as const
const HALF = { base: 'half', dots: 0 } as const

// Two measures with a rehearsal mark, of two verses, and one of chords alone.
function verses(): Score {
  const score = newScore({
    id: 'score',
    title: 'Two Verses',
    instrument: 'piano',
    key: { fifths: 1, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 3,
  })
  const note = { step: 'G', alter: 0, octave: 4 } as const
  const sung: Event[] = [
    {
      duration: QUARTER,
      notes: [note],
      chordSymbol: 'G',
      lyrics: [
        { verse: 1, text: 'Pa', hyphenAfter: true },
        { verse: 2, text: 'High' },
      ],
    },
    {
      duration: QUARTER,
      notes: [note],
      lyrics: [
        { verse: 1, text: 'per' },
        { verse: 2, text: 'up' },
      ],
    },
    {
      duration: HALF,
      notes: [note],
      chordSymbol: 'D/F#',
      lyrics: [{ verse: 1, text: 'kites' }],
    },
  ]
  const alone: Event[] = [
    { duration: HALF, notes: [], chordSymbol: 'Em' },
    { duration: HALF, notes: [], chordSymbol: 'loud' },
  ]
  const [, , last] = score.measures
  if (last) Object.assign(last, { rehearsal: 'End', repeatEnd: true })
  const measures = score.parts[0]?.staves[0]?.measures ?? []
  measures.forEach((measure, index) => {
    if (index !== 1) measure.voices = [{ events: index === 0 ? sung : alone }]
  })
  return score
}

test('a score’s chord names and words are a song, with a section for each verse', () => {
  assert.deepEqual(songFromScore(verses(), 'song'), {
    song: {
      id: 'song',
      schemaVersion: 1,
      title: 'Two Verses',
      key: { fifths: 1, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      sections: [
        {
          name: 'Verse 1',
          lines: [
            {
              kind: 'words',
              text: 'Paper kites',
              chords: [
                { at: 0, name: 'G' },
                { at: 6, name: 'D/F#' },
              ],
            },
          ],
        },
        {
          name: 'Verse 2',
          lines: [
            {
              kind: 'words',
              text: 'High up',
              chords: [
                { at: 0, name: 'G' },
                { at: 7, name: 'D/F#' },
              ],
            },
          ],
        },
        {
          name: 'End',
          lines: [
            {
              kind: 'chords',
              text: '|  loud |',
              chords: [{ at: 2, name: 'Em' }],
            },
          ],
        },
      ],
    },
    told: [
      { what: 'The notes', count: 1 },
      {
        what: 'Repeats, endings, and jumps: each measure is written once',
        count: 1,
      },
      // Two chords in one measure of each verse.
      { what: 'How long some chords are held', count: 2 },
    ],
  })
})

test('a score’s lines are the song’s, as they were printed', () => {
  const score = verses()
  const [first, second, last] = score.measures
  assert.ok(first && second && last)
  delete last.rehearsal
  last.starts = 'line'
  const { song } = songFromScore(score, 'song')
  assert.deepEqual(
    song.sections.map(({ name, lines }) => [
      name,
      ...lines.map(({ kind }) => kind),
    ]),
    [
      ['Verse 1', 'words', 'chords'],
      ['Verse 2', 'words', 'chords'],
    ],
  )
})

// A score of rests with a chord named, or a word sung, at a quarter note of a
// measure.
function chart(
  measures: number,
  named: { measure: number; beat: number; name?: string; word?: string }[],
): Score {
  const score = newScore({
    id: 'score',
    title: 'Chart',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
  score.parts[0]?.staves[0]?.measures.forEach((measure, index) => {
    const events = [0, 1, 2, 3].map((beat): Event => {
      const at = named.find((one) => one.measure === index && one.beat === beat)
      return {
        duration: QUARTER,
        notes: [],
        ...(at?.name && { chordSymbol: at.name }),
        ...(at?.word && { lyrics: [{ verse: 1, text: at.word }] }),
      }
    })
    measure.voices = [{ events }]
  })
  return score
}

test('a chord of a score is held in the song as long as in the score, through measures that name none', () => {
  const { song, told } = songFromScore(
    chart(12, [
      { measure: 0, beat: 0, name: 'C' },
      { measure: 8, beat: 0, name: 'G' },
      { measure: 10, beat: 0, name: 'F' },
      { measure: 10, beat: 3, name: 'G' },
      { measure: 11, beat: 2, name: 'C' },
    ]),
    'song',
  )
  assert.equal(
    songText(song),
    [
      '| C | . | . | . |',
      '| . | . | . | . |',
      '| G | . | F . . G | . C |',
    ].join('\n'),
  )
  assert.deepEqual(told, [])
  // Four quarter notes a measure, at 120 a minute.
  assert.deepEqual(
    playSong(song).chords.map(({ name, start, end }) => [name, start, end]),
    [
      ['C', 0, 16],
      ['G', 16, 20],
      ['F', 20, 21.5],
      ['G', 21.5, 23],
      ['C', 23, 24],
    ],
  )
  assert.equal(leadSheetFromSong(song, 'lead').score.measures.length, 12)
})

test('a song of words says that it does not keep how long chords are held, unless each has one measure', () => {
  const toldOf = (second: number) => {
    const words = [0, 1].map((measure) => ({ measure, beat: 1, word: 'la' }))
    const score = chart(2, [
      { measure: 0, beat: 0, name: 'C' },
      { measure: 1, beat: second, name: 'G' },
      ...words,
    ])
    return whatIn(songFromScore(score, 'song').told)
  }
  assert.deepEqual(toldOf(0), [])
  assert.deepEqual(toldOf(2), ['How long some chords are held'])
})

test('a score with no words and no chord names is refused in words', () => {
  const silent = newScore({
    id: 'score',
    title: '',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  assert.throws(
    () => songFromScore(silent, 'song'),
    new SongError('This score has no words and no chord names.'),
  )
})
