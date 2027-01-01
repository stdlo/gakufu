import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSong, songToChordPro, type Song } from '../src/index.ts'
import { paperKites } from './songs.ts'

const IN_CHORDPRO = `{title: Paper Kites}
{artist: The Tea Towels}
{key: G}
{capo: 2}
{tempo: 96}
{duration: 3:20}
{define: G base-fret 1 frets 3 2 0 0 0 3}
{define: Em7 base-fret 7 frets x 1 3 1 2 1}
{comment: Strum (Verse), eighths: D - D U - U D U}
{comment: Strum (Chorus), sixteenths in triplets, 100 bpm: D> Ux x . (7)}

{comment: Intro}
{start_of_tab}
G
e|-----3---|
B|---0-----|
{end_of_tab}

{start_of_verse: Verse 1}
{comment: softly}
[G]Paper kites [F]above the lane

[*slow]Climb [(F/A)]again [D*][*x2]
{end_of_verse}

{start_of_chorus: Chorus x2}
| [F] | [C] [*(hold)] |
{end_of_chorus}

{comment: Verse 1}
`

test('a song is written in ChordPro, its key as the shapes over the capo have it', () => {
  assert.deepEqual(songToChordPro(paperKites()), {
    text: IN_CHORDPRO,
    told: [{ what: 'Strum patterns, written as comments', count: 1 }],
  })
})

test('a song read from the ChordPro it was written in is the same but for its strum patterns', () => {
  const { strums: _, sections, ...song } = paperKites()
  const { song: read } = readSong(IN_CHORDPRO, 'kites')
  assert.deepEqual(read, {
    ...song,
    sections: [
      {
        lines: [
          {
            kind: 'remark',
            text: 'Strum (Verse), eighths: D - D U - U D U',
          },
          {
            kind: 'remark',
            text: 'Strum (Chorus), sixteenths in triplets, 100 bpm: D> Ux x . (7)',
          },
        ],
      },
      ...sections,
    ],
  })
})

test('words in parentheses with chords at their end come back from ChordPro on a line of their own', () => {
  for (const [sung, chordPro] of [
    ['    G\n(oh)', '(oh)[G]'],
    ['       G C\n(softly)', '(softly[G]) [C]'],
    ['   G    D\n(oh)', '(oh[G])    [D]'],
    ['    D   G\n(yeah)', '(yea[D]h)  [G]'],
    ['       G\n(oh)', '(oh)   [G]'],
  ]) {
    const { song } = readSong(`[Verse]\n${sung}\nwalking home`, 'song')
    const { text } = songToChordPro(song)
    assert.equal(
      text,
      `{start_of_verse: Verse}\n${chordPro}\nwalking home\n{end_of_verse}\n`,
    )
    assert.deepEqual(readSong(text, 'song').song, song)
  }
})

test('a song of words alone comes back from ChordPro', () => {
  const { strums: _, shapes: __, ...kites } = paperKites()
  const song: Song = {
    ...kites,
    sections: [
      {
        name: 'Verse',
        lines: [
          { kind: 'words', text: 'Paper kites', chords: [] },
          { kind: 'words', text: 'above the lane', chords: [] },
        ],
      },
    ],
  }
  assert.deepEqual(readSong(songToChordPro(song).text, 'kites').song, song)
})

test('a tempo with a fraction comes back from ChordPro', () => {
  const song = { ...readSong('G\nla', 'song').song, tempo: 80 / 1.5 }
  const { text } = songToChordPro(song)
  assert.match(text, /^\{tempo: 53\.33\}$/m)
  assert.equal(readSong(text, 'song').song.tempo, 53.33)
})

test('a bracket among the words, which ChordPro has no way to write, is a parenthesis, and said to be', () => {
  const song = readSong('G\nla [oh] la', 'song').song
  assert.deepEqual(songToChordPro(song), {
    text: '[G]la (oh) la\n',
    told: [
      { what: 'Brackets among the words, written as parentheses', count: 1 },
    ],
  })
})
