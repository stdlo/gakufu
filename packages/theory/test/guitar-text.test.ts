import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  durationTicks,
  holdsChordSheet,
  importGuitarText,
  TICKS_PER_QUARTER,
  unevenMeasures,
  type Score,
} from '@gakufu/core'
import { chordTones } from '../src/index.ts'

function read(text: string) {
  return importGuitarText(text, 'score', chordTones)
}

// Each measure as its events, each as its length in eighth notes, its chord
// symbol in brackets, its frets as "string/fret", and its syllable, with a
// hyphen when the word goes on.
function measuresOf(score: Score): string[] {
  assert.deepEqual(unevenMeasures(score), [])
  const measures = score.parts[0]?.staves[0]?.measures ?? []
  return measures.map(({ voices: [voice] }) =>
    (voice?.events ?? [])
      .map(({ duration, chordSymbol, notes, lyrics }) => {
        const [lyric] = lyrics ?? []
        return [
          durationTicks(duration) / (TICKS_PER_QUARTER / 2),
          ...(chordSymbol ? [`[${chordSymbol}]`] : []),
          ...notes.map(({ string, fret }) => `${string}/${fret}`),
          ...(lyric ? [lyric.text + (lyric.hyphenAfter ? '-' : '')] : []),
        ].join(' ')
      })
      .join(' | '),
  )
}

function written(...lines: string[]): string[] {
  return measuresOf(read(lines.join('\n')).score)
}

function reported(...lines: string[]): string[] {
  return read(lines.join('\n')).report.items.map(
    ({ what, outcome, count, firstMeasure }) =>
      `${what}: ${outcome} ${count} in ${firstMeasure + 1}`,
  )
}

describe('the ways chords are written', () => {
  test('with dashes or commas between them', () => {
    const four = ['8 [G]', '8 [D]', '8 [Em]', '8 [C]']
    assert.deepEqual(written('G-D-Em-C'), four)
    assert.deepEqual(written('G - D - Em - C'), four)
    assert.deepEqual(written('G, D, Em, C'), four)
    assert.deepEqual(written('G,D,Em,C'), four)
  })

  test('with a dash or a comma in a name, or in a word', () => {
    assert.deepEqual(written('A-7  D7  F#m-5'), [
      '8 [A-7]',
      '8 [D7]',
      '8 [F#m-5]',
    ])
    assert.deepEqual(written('G', 'A-men'), ['4 [G] A- | 4 men'])
  })

  test('with an asterisk, in parentheses, and with a small letter for the bass', () => {
    assert.deepEqual(written('G*  C5  D/f#', 'Over the hills'), [
      '2 [G] Over | 2 [C5] the | 4 [D/F#] hills',
    ])
    assert.deepEqual(written('G  D  (Em)  C'), [
      '8 [G]',
      '8 [D]',
      '8 [Em]',
      '8 [C]',
    ])
    assert.deepEqual(written('G  (D  Cadd9)  C'), [
      '8 [G]',
      '8 [D]',
      '8 [Cadd9]',
      '8 [C]',
    ])
  })

  test('as names the app does not know, alone on their line', () => {
    assert.deepEqual(written('Dadd4  C2', 'Over the hills'), [
      '8 [Dadd4] Over',
      '4 [C2] the | 4 hills',
    ])
  })
})

describe('names that are words too', () => {
  test('"Go", "Do", and names made of the letters of chords are sung', () => {
    assert.deepEqual(written('G', 'Go', 'D', 'Go Go Go'), [
      '8 [G] Go',
      '2 [D] Go | 2 Go | 4 Go',
    ])
    assert.deepEqual(written('G', 'Bob', 'A Go Go', 'Do'), [
      '8 [G] Bob',
      '2 A | 2 Go | 4 Go',
      '8 Do',
    ])
    assert.equal(holdsChordSheet('Go\nDo\nBoom Boom', chordTones), false)
  })

  test('"Go" beside a chord that is no word is a chord', () => {
    assert.deepEqual(written('G  Go  Am'), ['8 [G]', '8 [Go]', '8 [Am]'])
  })
})

describe('what is never sung or played', () => {
  test('a tuning, a list of chords, and other lines that name what they tell', () => {
    const heading = [
      'Down in the Valley',
      'Tuning: D A D G B E',
      'Chords: G C D Em',
      'Strumming: D D U U D U',
      'Key: G',
      'Capo: 2nd fret',
      '',
      'G        D7',
      'Down in the valley',
    ]
    const { score } = read(heading.join('\n'))
    assert.deepEqual(measuresOf(score), [
      '4 [G] Down | 4 in',
      '4 [D7] the | 4 valley',
    ])
    assert.equal(score.title, 'Down in the Valley')
    assert.equal(score.parts[0]?.capo, 2)
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
    assert.deepEqual(score.measures[0]?.key, { fifths: 1, mode: 'major' })
    assert.deepEqual(reported(...heading).slice(3), [
      'Lines of words before the music, such as the artist: dropped 2 in 1',
    ])
  })

  test('the same with no colon, but not words that start like them', () => {
    const { score } = read('Tuning E A D G B E\nChords G C\nCapo 3\n\nG\nla')
    assert.deepEqual(measuresOf(score), ['8 [G] la'])
    assert.equal(score.title, '')
    assert.equal(score.parts[0]?.capo, 3)
    assert.deepEqual(written('G', 'Time after time'), [
      '2 [G] Time | 2 after | 4 time',
    ])
  })

  test('the shapes of chords, before the music and after it', () => {
    const sheet = [
      'Am  x02210',
      'G major: 320003',
      'D = x-x-0-2-3-2   Em 0 2 2 0 0 0',
      '',
      '[Verse]',
      'Am    G',
      'la la la',
      '',
      'C   (x32010)',
    ]
    assert.deepEqual(written(...sheet), ['4 [Am] la | 4 la', '8 [G] la'])
    assert.deepEqual(reported(...sheet).slice(4), [
      'Chord shapes, such as "x02210": dropped 4 in 1',
      'Section name "Verse": dropped 1 in 1',
    ])
  })

  test('a number is no shape and no repeat count', () => {
    assert.deepEqual(written('G', 'Party in 1999', 'C', 'Call 555123 now'), [
      '2 [G] Party | 2 in | 4 1999',
      '2 [C] Call | 2 555123 | 4 now',
    ])
  })
})

describe('chords in brackets', () => {
  test('on a line of their own are over the words of the next', () => {
    assert.deepEqual(
      written(
        '[G]                [C]      [G]',
        'The water is wide, I cannot get over',
      ),
      [
        '2 [G] The | 2 water | 2 is | 2 wide,',
        '4 [C] I | 4 cannot',
        '4 [G] get | 4 over',
      ],
    )
  })

  test('several in one bracket are chords and no section', () => {
    const sheet = ['[Interlude]', '[G C G D]']
    assert.deepEqual(written(...sheet), ['8 [G]', '8 [C]', '8 [G]', '8 [D]'])
    assert.deepEqual(reported(...sheet).slice(4), [
      'Section name "Interlude": dropped 1 in 1',
    ])
    assert.deepEqual(written('[G C]Over the [D]hills'), [
      '8 [G]',
      '4 [C] Over | 4 the',
      '8 [D] hills',
    ])
  })
})
