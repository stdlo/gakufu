import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  durationTicks,
  holdsChordSheet,
  importGuitarText,
  TICKS_PER_QUARTER,
  unevenMeasures,
  type ChordSheetOptions,
  type Score,
} from '@gakufu/core'
import {
  chordShapes,
  chordTones,
  parseChord,
  namesShape,
} from '../src/index.ts'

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

describe('chords strummed', () => {
  function strummed(...lines: string[]) {
    return importGuitarText(lines.join('\n'), 'score', chordTones, {
      shapes: chordShapes,
    })
  }

  function strums(...lines: string[]): string[] {
    return measuresOf(strummed(...lines).score)
  }

  function told(...lines: string[]): string[] {
    return strummed(...lines).report.items.map(
      ({ what, outcome, count, firstMeasure }) =>
        `${what}: ${outcome} ${count} in ${firstMeasure + 1}`,
    )
  }

  // The pitches of a measure's first strum, from the lowest.
  function pitches(score: Score, measure: number): string {
    const [voice] = score.parts[0]?.staves[0]?.measures[measure]?.voices ?? []
    return (voice?.events[0]?.notes ?? [])
      .map(({ step, alter, octave }) => {
        const sign = alter === 0 ? '' : alter > 0 ? '#' : 'b'
        return `${step}${sign}${octave}`
      })
      .join(' ')
  }

  const E = '6/0 5/2 4/2 3/1 2/0 1/0'
  const B = '5/2 4/4 3/4 2/4 1/2'
  const A = '5/0 4/2 3/2 2/2 1/0'
  const C_SHARP_MINOR = '5/4 4/6 3/6 2/5 1/4'
  const G = '6/3 5/2 4/0 3/0 2/0 1/3'
  const C = '5/3 4/2 3/0 2/1 1/0'
  const D = '4/0 3/2 2/3 1/2'

  const MORNING = [
    '[Intro]',
    'E     B     A',
    '',
    '[Verse]',
    'E          B          A',
    '     The morning comes in slow',
    '    E            C#m',
    'And all the hills are quiet',
  ]

  test('once each and held, in their usual shapes, with their words under them', () => {
    const { score } = strummed(...MORNING)
    assert.deepEqual(measuresOf(score), [
      `8 [E] ${E}`,
      `8 [B] ${B}`,
      `8 [A] ${A}`,
      `8 [E] ${E} The`,
      `8 [B] ${B} morning comes`,
      `8 [A] ${A} in slow And`,
      `8 [E] ${E} all the hills`,
      `8 [C#m] ${C_SHARP_MINOR} are quiet`,
    ])
    assert.equal(score.parts[0]?.showTab, true)
    assert.deepEqual(score.measures[0]?.key, { fifths: 4, mode: 'major' })
    assert.equal(pitches(score, 0), 'E2 B2 E3 G#3 B3 E4')
    assert.equal(pitches(score, 7), 'C#3 G#3 C#4 E4 G#4')
  })

  test('are told of with where their shapes are from, and not as a melody', () => {
    assert.deepEqual(told(...MORNING), [
      'Measures and rhythm, a guess: a measure for each chord, strummed once: changed 1 in 1',
      'Time signature: the text gives none, so 4/4: changed 1 in 1',
      'Key signature: the text gives none, so the best fit for the chords: changed 1 in 1',
      'Section name “Intro”: dropped 1 in 1',
      'Section name “Verse”: dropped 1 in 4',
      'Chord shapes: none given for E, B, A, C#m, so the usual ones: changed 4 in 1',
    ])
  })

  test('in 3/4 last the measure, and once more where words go on with no new chord', () => {
    assert.deepEqual(
      strums(
        'Time: 3/4',
        '',
        'G                    C       G',
        'Amazing grace, how sweet the sound,',
        '                         D',
        'That saved a wretch like me.',
      ),
      [
        `6 [G] ${G} Amazing grace, how`,
        `6 [C] ${C} sweet the`,
        `6 [G] ${G} sound,`,
        `6 ${G} That saved a wretch like`,
        `6 [D] ${D} me.`,
      ],
    )
  })

  test('are struck again in a measure that holds one written once for two', () => {
    const { score } = importGuitarText('E  B  A', 'score', chordTones, {
      shapes: chordShapes,
      fillsPhrases: true,
    })
    assert.deepEqual(measuresOf(score), [
      `8 [E] ${E}`,
      `8 [B] ${B}`,
      `8 [A] ${A}`,
      `8 [A] ${A}`,
    ])
  })

  test('share a measure as the text has them, a cut word joined by its hyphen', () => {
    assert.deepEqual(strums('| G  C | D . . G |'), [
      `4 [G] ${G} | 4 [C] ${C}`,
      `6 [D] ${D} | 2 [G] ${G}`,
    ])
    assert.deepEqual(strums('[G]A-las, my [C]love'), [
      `8 [G] ${G} A-las, my`,
      `8 [C] ${C} love`,
    ])
  })

  test('that cross the middle of a measure are tied there, as any long note is', () => {
    const { score } = strummed('| G D . . |')
    const [measure] = score.parts[0]?.staves[0]?.measures ?? []
    assert.deepEqual(
      measure?.voices[0]?.events.map(({ duration, notes, chordSymbol }) => [
        duration.base,
        chordSymbol,
        notes.every(({ tieToNext }) => tieToNext === true),
      ]),
      [
        ['quarter', 'G', false],
        ['quarter', 'D', true],
        ['half', undefined, false],
      ],
    )
  })

  test('are silent before the first chord, at "N.C.", and for a name with no known shape', () => {
    const sheet = ['Oh [G]my', '[N.C.]so [Dadd4]long, [C]love']
    assert.deepEqual(strums(...sheet), [
      '8 Oh',
      `8 [G] ${G} my`,
      '8 [N.C.] so',
      '8 [Dadd4] long,',
      `8 [C] ${C} love`,
    ])
    assert.deepEqual(told(...sheet).slice(3), [
      'Chord shapes: none given for G, C, so the usual ones: changed 2 in 1',
      'Chords with no known shape, their names over rests: Dadd4: dropped 1 in 1',
    ])
  })

  test('over a capo are held as they are named, and written as they sound', () => {
    const { score } = strummed('Capo 2', '', 'G  C  D')
    assert.deepEqual(measuresOf(score), [
      `8 [G] ${G}`,
      `8 [C] ${C}`,
      `8 [D] ${D}`,
    ])
    assert.equal(pitches(score, 0), 'A2 C#3 E3 A3 C#4 A4')
    assert.deepEqual(score.measures[0]?.key, { fifths: 3, mode: 'major' })
  })

  test('over a capo are in the key that sounds, whichever of the two the text gives', () => {
    const keyOf = (line: string) =>
      strummed('Capo 2', line, '', 'G  C  D').score.measures[0]?.key
    assert.deepEqual(keyOf('Key: A'), { fifths: 3, mode: 'major' })
    assert.deepEqual(keyOf('Key: G'), { fifths: 3, mode: 'major' })
    assert.ok(
      told('Capo 2', 'Key: G', '', 'G  C  D').includes(
        'Key signature, given as named, written as it sounds: changed 1 in 1',
      ),
    )
  })

  test('on a guitar tuned down alike are held as they are named', () => {
    const { score } = strummed('Tune down half a step', '', 'E  A')
    assert.deepEqual(measuresOf(score), [`8 [E] ${E}`, `8 [A] ${A}`])
    assert.equal(pitches(score, 0), 'Eb2 Bb2 Eb3 G3 Bb3 Eb4')
  })

  test('in another tuning are held in shapes that fit it', () => {
    assert.deepEqual(strums('Tuning: D A D G B E', '', 'D  A'), [
      '8 [D] 6/0 5/0 4/0 3/2 2/3 1/2',
      `8 [A] ${A}`,
    ])
  })

  test('are held in the shapes the text gives, at its top or its foot', () => {
    const verse = ['G        Em', 'Over the hills', 'C     D', 'I am home']
    const measures = [
      '8 [G] 6/3 5/2 4/0 3/0 2/3 1/3 Over the',
      '8 [Em] 6/0 5/2 4/2 3/0 2/0 1/3 hills',
      '8 [C] 5/3 4/2 3/0 2/1 1/3 I am',
      '8 [D] 4/0 3/2 2/3 1/2 home',
    ]
    const shapes = ['G 320033', 'Em: 022003 (light)', 'C  (x32013)']
    assert.deepEqual(strums(...shapes, '', ...verse), measures)
    assert.deepEqual(strums(...verse, '', ...shapes), measures)
    assert.deepEqual(
      strums('Chords: G 320033 E minor 022003 C x-3-2-0-1-3', '', ...verse),
      measures,
    )
    assert.deepEqual(told(...verse, '', ...shapes).slice(3), [
      'Chord shapes: none given for D, so the usual ones: changed 1 in 1',
    ])
  })

  test('are held in a shape the text gives for a name the app does not know', () => {
    assert.deepEqual(strums('Dadd4 xx0033', '', 'Dadd4'), [
      '8 [Dadd4] 4/0 3/0 2/3 1/3',
    ])
  })

  test('are held in their usual shape where the one given is another chord, or for another tuning', () => {
    const wrong = ['G 320002', '', 'G']
    assert.deepEqual(strums(...wrong), [`8 [G] ${G}`])
    assert.deepEqual(told(...wrong).slice(3), [
      'Chord shape “G 320002”: not that chord in this tuning: dropped 1 in 1',
    ])
    // The 99th fret would be a G, on a longer neck.
    assert.deepEqual(strums('G x-x-12-12-12-99', '', 'G'), [`8 [G] ${G}`])
    assert.deepEqual(strums('Tuning: D A D G B E', 'E 022100', '', 'E'), [
      '8 [E] 6/2 5/2 4/2 3/1 2/0 1/0',
    ])
  })

  test('beside a tab are written as the tab is', () => {
    const tab = [
      'e|---0---|',
      'B|---1---|',
      'G|---0---|',
      'D|---2---|',
      'A|---3---|',
      'E|-------|',
    ]
    const { score } = strummed(...tab, '', '[Verse]', 'G', 'Over')
    assert.deepEqual(measuresOf(score).slice(1), [`8 [G] ${G} Over`])
  })
})

describe('what is known of a song besides its text', () => {
  function readWith(options: ChordSheetOptions, ...lines: string[]) {
    return importGuitarText(lines.join('\n'), 'score', chordTones, {
      shapes: chordShapes,
      ...options,
    }).score
  }

  test('comes before what the text says', () => {
    const score = readWith(
      { known: { capo: 3, tuning: 'D A D G B E', key: 'F' } },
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
    const score = readWith({ known: { capo: 0 } }, 'Capo 2', '', 'G')
    assert.equal(score.parts[0]?.capo, undefined)
  })

  test('leaves the text to say what it does not', () => {
    const known = { capo: undefined, tuning: '', key: '' }
    const score = readWith({ known }, 'Capo 2', 'Drop D', '', 'G')
    assert.equal(score.parts[0]?.capo, 2)
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
  })

  test('is refused where it can’t be read, with how to write it', () => {
    assert.throws(() => readWith({ known: { tuning: 'G C E A' } }, 'G'), {
      message: 'The tuning can’t be read. Name its 6 strings, lowest first.',
    })
    assert.throws(() => readWith({ known: { key: 'H' } }, 'G'), {
      message: 'The key can’t be read. Write it as “G” or “F#m”.',
    })
  })

  test('gives the shapes its chords are strummed in, but for a chord the text has a shape for', () => {
    const score = readWith(
      {
        shownShapes: [
          { name: 'G', written: '320033', frets: [3, 2, 0, 0, 3, 3] },
          { name: 'C', written: 'x35553', frets: [undefined, 3, 5, 5, 5, 3] },
        ],
      },
      'C x32010',
      '',
      'G  C',
    )
    assert.deepEqual(measuresOf(score), [
      '8 [G] 6/3 5/2 4/0 3/0 2/3 1/3',
      '8 [C] 5/3 4/2 3/0 2/1 1/0',
    ])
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
