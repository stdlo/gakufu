import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  durationTicks,
  holdsChordSheet,
  importGuitarText,
  TICKS_PER_QUARTER,
  unevenMeasures,
  type KnownFacts,
  type Score,
} from '@gakufu/core'
import { chordTones, parseChord, namesShape } from '../src/index.ts'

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
      '8 [G] Over',
      '8 [C5] the',
      '8 [D/F#] hills',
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

  test('the names of the strings alone on a line before the song, but not over words', () => {
    const heading = read('Eb Ab Db Gb Bb Eb\n\n[Verse]\nG\nla').score
    assert.deepEqual(measuresOf(heading), ['8 [G] la'])
    assert.deepEqual(heading.parts[0]?.tuning, [39, 44, 49, 54, 58, 63])
    const sung = read('E A D G B E\nla la la la la la').score
    assert.deepEqual(
      sung.parts[0]?.staves[0]?.measures.flatMap(({ voices }) =>
        voices.flatMap(({ events }) =>
          events.flatMap(({ chordSymbol }) => chordSymbol ?? []),
        ),
      ),
      ['E', 'A', 'D', 'G', 'B', 'E'],
    )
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

  test('a chord name listed under "Chords:" among shapes', () => {
    const list = ['Chords:', 'G  320003', 'G13b9#11', 'C  x32010']
    assert.deepEqual(written(...list, '', 'G', 'la'), ['8 [G] la'])
  })

  test('a list of chord names on the lines under "Chords:"', () => {
    const verse = ['G        D7', 'Down in the valley']
    const verseMeasures = ['4 [G] Down | 4 in', '4 [D7] the | 4 valley']
    const list = ['Chords:', 'G D7 C', 'Em Am']
    assert.deepEqual(written(...list, '', ...verse), verseMeasures)
    assert.deepEqual(written(...verse, '', ...list), verseMeasures)
    // Names over words, or between bar lines, are the song's.
    assert.deepEqual(written('Chords:', ...verse), verseMeasures)
    assert.deepEqual(written('Chords:', '| G | D7 |'), ['8 [G]', '8 [D7]'])
    // With nothing else to play, so is the list.
    assert.deepEqual(written('Chords:', 'G D7'), ['8 [G]', '8 [D7]'])
  })

  test('the shapes a key is played in', () => {
    const { score } = read('Key: A (shapes G)\nCapo 2\n\nG\nla')
    assert.deepEqual(score.measures[0]?.key, { fifths: 3, mode: 'major' })
    assert.deepEqual(measuresOf(score), ['8 [G] la'])
  })

  test("words inside ChordPro's directives for a tab", () => {
    const tab = ['{start_of_tab}', 'Let it ring', '{end_of_tab}']
    const verse = ['[G]Over the hills']
    const verseMeasures = ['2 [G] Over | 2 the | 4 hills']
    assert.deepEqual(written(...verse, ...tab, ...verse), [
      ...verseMeasures,
      ...verseMeasures,
    ])
    assert.deepEqual(reported(...verse, ...tab).slice(4), [
      'Lines that are not sung, such as comments: dropped 1 in 1',
    ])
    // A tab that nothing ends does not take the song with it.
    assert.deepEqual(written('{start_of_tab}', ...verse, 'and home'), [
      ...verseMeasures,
      '4 and | 4 home',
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
      'Chord shapes, such as “x02210”: dropped 4 in 1',
      'Section name “Verse”: dropped 1 in 1',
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
      'Section name “Interlude”: dropped 1 in 1',
    ])
    assert.deepEqual(written('[G C]Over the [D]hills'), [
      '8 [G]',
      '4 [C] Over | 4 the',
      '8 [D] hills',
    ])
  })
})

describe('whole sheets', () => {
  test('with a tuning, chord shapes, a capo, an intro of chords alone, and bar lines in the chorus', () => {
    const sheet = [
      'Down in the Valley',
      'Traditional',
      'Tuning: D A D G B E',
      'Chords used:',
      'G   320003',
      'C   x32010',
      'D7  xx0212',
      'Capo: 2nd fret',
      'Key: G',
      '',
      '[Intro]',
      'G  D7  G',
      '',
      '[Verse 1]',
      'G                          D7',
      'Down in the valley, the valley so low',
      '                                G',
      'Hang your head over, hear the wind blow',
      '',
      '(Chorus)',
      '| G           | D7        | %     |',
      'Hear the wind blow, dear, hear it',
      '',
      'Instrumental:',
      'G - C - D7 - G  (x2)',
      '',
      '[Verse 2]',
      'G                D7',
      'Roses love sunshine, violets love dew',
      '             C  (hold)   G',
      'Angels in heaven know I love you',
    ]
    const { score } = read(sheet.join('\n'))
    assert.equal(score.title, 'Down in the Valley')
    assert.equal(score.parts[0]?.capo, 2)
    assert.equal(score.parts[0]?.showTab, undefined)
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
    assert.deepEqual(score.measures[0]?.key, { fifths: 1, mode: 'major' })
    assert.deepEqual(measuresOf(score), [
      '8 [G]',
      '8 [D7]',
      '8 [G]',
      '1 [G] Down | 1 in | 1 the | 1 valley, | 4 the',
      '2 [D7] valley | 2 so | 4 low',
      '1 Hang | 1 your | 1 head | 1 over, | 1 hear | 1 the | 2',
      '4 [G] wind | 4 blow',
      '2 [G] Hear | 2 the | 4 wind',
      '4 [D7] blow, | 4 dear,',
      '4 [D7] hear | 4 it',
      '8 [G]',
      '8 [C]',
      '8 [D7]',
      '8 [G]',
      '4 [G] Roses | 4 love',
      '2 [D7] sunshine, | 2 violets | 2 love | 2 dew Angels in',
      '2 [C] heaven | 2 know | 4 I',
      '4 [G] love | 4 you',
    ])
    assert.deepEqual(reported(...sheet).slice(2), [
      'Time signature: the text gives none, so 4/4: changed 1 in 1',
      'Lines of words before the music, such as the artist: dropped 2 in 1',
      'Chord shapes, such as “x02210”: dropped 3 in 1',
      'Section name “Intro”: dropped 1 in 1',
      'Section name “Verse 1”: dropped 1 in 4',
      'Section name “Chorus”: dropped 1 in 8',
      '“%” signs, written out as the measure before: changed 1 in 8',
      'Section name “Instrumental”: dropped 1 in 11',
      'Repeat counts, such as “x2”: the music is written once: dropped 1 in 11',
      'Section name “Verse 2”: dropped 1 in 15',
      'Words on a line of chords, such as “(hold)”: dropped 1 in 17',
    ])
  })

  const RIFF = [
    'Am                  C',
    'e|-----------------|-----------------|',
    'B|-----1-------1---|-----1-------1---|',
    'G|---2---2---2---2-|---0---0---0---0-|',
    'D|-2-------2-------|-2-------2-------|',
    'A|-0-------0-------|-3-------3-------|',
    'E|-----------------|-----------------|',
  ]
  const RIFF_MEASURES = [
    '1 [Am] 5/0 4/2 | 1 3/2 | 1 2/1 | 1 3/2 | 1 5/0 4/2 | 1 3/2 | 1 2/1 | 1 3/2',
    '1 [C] 5/3 4/2 | 1 3/0 | 1 2/1 | 1 3/0 | 1 5/3 4/2 | 1 3/0 | 1 2/1 | 1 3/0',
  ]

  test('with a tab of the intro and two verses of words', () => {
    const sheet = [
      'Wayfaring Stranger',
      'Capo 2',
      '',
      '[Intro]',
      ...RIFF,
      '(play twice)',
      '',
      '[Verse 1]',
      'Am',
      'I am a poor wayfaring stranger',
      'Dm                  Am',
      'Travelling through this world alone',
      '',
      '[Verse 2]',
      'F                  C',
      "I'm going there to see my father",
      'F                  E',
      "I'm going there no more to roam",
    ]
    const { score } = read(sheet.join('\n'))
    assert.equal(score.title, 'Wayfaring Stranger')
    assert.equal(score.parts[0]?.capo, 2)
    assert.equal(score.parts[0]?.showTab, true)
    // Over the capo the chords of A minor sound as those of B minor.
    assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
    assert.deepEqual(measuresOf(score), [
      ...RIFF_MEASURES,
      '1 [Am] I | 1 am | 1 a | 1 poor | 1 wayfaring | 1 stranger | 2',
      '4 [Dm] Travelling | 4 through',
      '2 [Am] this | 2 world | 4 alone',
      "2 [F] I'm | 2 going | 2 there | 2 to",
      '2 [C] see | 2 my | 4 father',
      "2 [F] I'm | 2 going | 2 there | 2 no",
      '2 [E] more | 2 to | 4 roam',
    ])
    assert.deepEqual(reported(...sheet), [
      'Measures and rhythm, a guess: a measure for each chord, its words spread evenly: changed 1 in 3',
      'Melody: a chord sheet has none, so rests: changed 1 in 3',
      'Rhythm: a guess from how the tab is spaced: changed 16 in 1',
      'Time signature: the text gives none, so 4/4: changed 1 in 1',
      'Key signature: the text gives none, so the best fit for the notes and the chords: changed 1 in 1',
      'Section name “Intro”: dropped 1 in 1',
      'Lines of words, such as lyrics and comments: dropped 1 in 2',
      'Section name “Verse 1”: dropped 1 in 3',
      'Section name “Verse 2”: dropped 1 in 6',
    ])
  })

  test('with a tab between two verses, and right under one with no line between', () => {
    const verse = ['G        C', 'Over the hills', 'D', 'and home']
    const verseMeasures = [
      '4 [G] Over | 4 the',
      '8 [C] hills',
      '4 [D] and | 4 home',
    ]
    assert.deepEqual(written(...verse, '', '[Riff]', ...RIFF, '', ...verse), [
      ...verseMeasures,
      ...RIFF_MEASURES,
      ...verseMeasures,
    ])
    assert.deepEqual(written(...verse, ...RIFF), [
      ...verseMeasures,
      ...RIFF_MEASURES,
    ])
  })

  test('with a verse of words alone before a tab keep the verse', () => {
    const first = ['[Verse 1]', 'G', 'Over the hills', '']
    const sheet = (name: string) => [...first, name, 'and home', '', ...RIFF]
    assert.deepEqual(written(...sheet('[Verse 2]')), [
      '2 [G] Over | 2 the | 4 hills',
      '4 and | 4 home',
      ...RIFF_MEASURES,
    ])
    // Words under the name of a tab tell how to play it.
    assert.deepEqual(written(...sheet('[Solo]')), [
      '2 [G] Over | 2 the | 4 hills',
      ...RIFF_MEASURES,
    ])
  })

  test('of a tab with the words sung to it under its chords are that tab', () => {
    const [chords = '', ...strings] = RIFF
    const sheet = [chords, 'Over the hills', ...strings]
    assert.deepEqual(written(...sheet), RIFF_MEASURES)
    assert.deepEqual(reported(...sheet).slice(3), [
      'Lines of words, such as lyrics and comments: dropped 1 in 1',
    ])
  })

  test('with a blank line after every line are read the same', () => {
    const sheet = ['[Verse]', 'G', 'Over', 'C', 'home', '[Riff]', ...RIFF]
    const measures = ['8 [G] Over', '8 [C] home', ...RIFF_MEASURES]
    assert.deepEqual(written(...sheet), measures)
    assert.deepEqual(written(...sheet.flatMap((line) => [line, ''])), measures)
  })

  test('with a tab that has no bar lines fill its last measure with rests', () => {
    const sheet = [
      '[Riff]',
      '------------',
      '------------',
      '------------',
      '---------0--',
      '---0--2-----',
      '3-----------',
      '',
      '[Verse]',
      'G',
      'Over the hills',
    ]
    assert.deepEqual(written(...sheet), [
      '1 6/3 | 1 5/0 | 1 5/2 | 1 4/0 | 4',
      '2 [G] Over | 2 the | 4 hills',
    ])
    assert.ok(
      reported(...sheet).includes(
        'Last measure of a tab with no bar lines, filled with rests: changed 1 in 1',
      ),
    )
  })
})

describe('what is known of a song besides its text', () => {
  function readWith(known: KnownFacts, ...lines: string[]) {
    return importGuitarText(lines.join('\n'), 'score', chordTones, known).score
  }

  test('comes before what the text says', () => {
    const score = readWith(
      { capo: 3, tuning: 'D A D G B E', key: 'F' },
      'Capo 2',
      'Key: G',
      'Tuning: E A D G B E',
      '',
      'D  G',
    )
    assert.equal(score.parts[0]?.capo, 3)
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
    assert.deepEqual(score.measures[0]?.key, { fifths: -1, mode: 'major' })
  })

  test('takes a capo off that the text has, when it is 0', () => {
    const score = readWith({ capo: 0 }, 'Capo 2', '', 'G')
    assert.equal(score.parts[0]?.capo, undefined)
  })

  test('leaves the text to say what it does not', () => {
    const known = { capo: undefined, tuning: '', key: '' }
    const score = readWith(known, 'Capo 2', 'Drop D', '', 'G')
    assert.equal(score.parts[0]?.capo, 2)
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
  })

  test('is refused where it can’t be read, with how to write it', () => {
    assert.throws(() => readWith({ tuning: 'G C E A' }, 'G'), {
      message: 'The tuning can’t be read. Name its 6 strings, lowest first.',
    })
    assert.throws(() => readWith({ key: 'H' }, 'G'), {
      message: 'The key can’t be read. Write it as “G” or “F#m”.',
    })
  })
})

test('a symbol over a capo is the name of the shape held, unless its notes are the chord it names', () => {
  const guitar = { tuning: [40, 45, 50, 55, 59, 64], capo: 2 }
  const chord = parseChord('G')
  assert.ok(chord)
  const naturals = (...steps: ('A' | 'B' | 'D' | 'E' | 'G')[]) =>
    steps.map((step) => ({ step, alter: 0 as const, octave: 4 }))
  assert.equal(namesShape(chord, [], guitar), true)
  assert.equal(namesShape(chord, naturals('A', 'E'), guitar), true)
  assert.equal(namesShape(chord, naturals('G', 'B', 'D'), guitar), false)
  assert.equal(namesShape(chord, [], { ...guitar, capo: 0 }), false)
})
