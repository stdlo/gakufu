import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  durationTicks,
  holdsChordSheet,
  importGuitarText,
  clearUnsure,
  setChordSymbol,
  STANDARD_GUITAR_TUNING,
  TabError,
  TICKS_PER_QUARTER,
  unevenMeasures,
  unsureOfTakes,
  type Event,
  type Score,
} from '../src/index.ts'

// The chords the tests know, each as its notes in semitones above C.
const CHORD_TONES = new Map([
  ['A', [9, 1, 4]],
  ['A7', [9, 1, 4, 7]],
  ['Am', [9, 0, 4]],
  ['C', [0, 4, 7]],
  ['D', [2, 6, 9]],
  ['D/F#', [2, 6, 9]],
  ['E', [4, 8, 11]],
  ['Em', [4, 7, 11]],
  ['F', [5, 9, 0]],
  ['G', [7, 11, 2]],
])

function chordTones(name: string): number[] | undefined {
  return CHORD_TONES.get(name)
}

function read(text: string) {
  return importGuitarText(text, 'score', chordTones)
}

function eventsOf(score: Score): Event[][] {
  const measures = score.parts[0]?.staves[0]?.measures ?? []
  return measures.map(({ voices }) => voices[0]?.events ?? [])
}

// Each measure as its rests, each rest as its length in eighth notes, its
// chord symbol in brackets, and its syllable, with a hyphen when the word
// goes on.
function written(text: string): string[] {
  return eventsOf(read(text).score).map((events) =>
    events
      .map(({ duration, chordSymbol, lyrics }) => {
        const [lyric] = lyrics ?? []
        return [
          durationTicks(duration) / (TICKS_PER_QUARTER / 2),
          ...(chordSymbol ? [`[${chordSymbol}]`] : []),
          ...(lyric ? [lyric.text + (lyric.hyphenAfter ? '-' : '')] : []),
        ].join(' ')
      })
      .join(' | '),
  )
}

function reported(text: string): string[] {
  return read(text).report.items.map(
    ({ what, outcome, count, firstMeasure }) =>
      `${what}: ${outcome} ${count} in ${firstMeasure + 1}`,
  )
}

const GUESS =
  'Measures and rhythm: a chord sheet has no bar lines and no note lengths, so both are a guess: a measure for each chord, with its words spread evenly over it: changed 1 in 1'
const BARS_KEPT =
  'Measures and rhythm: a chord sheet has no note lengths, so its words are spread evenly over each measure. Its bar lines are kept, and a line without them has a guess at measures, one for each chord: changed 1 in 1'
const NO_MELODY =
  'Melody: a chord sheet has none, so rests stand where it would be: changed 1 in 1'
const NO_TIME = 'Time signature: the text gives none, so 4/4: changed 1 in 1'
const NO_KEY =
  'Key signature: the text gives none, so the one that fits the chords best: changed 1 in 1'

// The sheets below are of songs in the public domain, with chords put to
// them here.

const AMAZING_GRACE = `Amazing Grace
John Newton
Time: 3/4
Capo 2

[Verse 1]
G                    C       G
Amazing grace, how sweet the sound,
                         D
That saved a wretch like me.
G                C           G
I once was lost, but now am found,
    Em       D       G
Was blind, but now I see.
`

const AMAZING_GRACE_MEASURES = [
  '2 [G] Amazing | 2 grace, | 2 how',
  '2 [C] sweet | 2 the | 2',
  '2 [G] sound, | 2 | 2',
  '1 That | 1 saved | 1 a | 1 wretch | 2 like',
  '2 [D] me. | 2 | 2',
  '1 [G] I | 1 once | 1 was | 1 lost, | 2',
  '2 [C] but | 2 now | 2 am',
  '2 [G] found, | 2 | 2 Was',
  '2 [Em] blind, | 2 | 2',
  '2 [D] but | 2 now | 2 I',
  '2 [G] see. | 2 | 2',
]

const SWING_LOW = `{title: Swing Low, Sweet Chariot}
{key: D}
{start_of_chorus}
Swing [D]low, sweet [G]chari[D]ot,
[D]Comin' for to carry me [A7]home.
{end_of_chorus}
`

const SWING_LOW_MEASURES = [
  '8 Swing',
  '4 [D] low, | 4 sweet',
  '8 [G] chari-',
  '8 [D] ot,',
  "1 [D] Comin' | 1 for | 1 to | 1 carry | 4 me",
  '8 [A7] home.',
]

const GREENSLEEVES = `Greensleeves
Time: 6/8
Key: Am

Intro:  | Am | G  Em | Am . . E . . |   x2

[Verse]
  Am             G
A-las, my love, you do me wrong,
   F               E
to cast me off dis-cour-teous-ly.
`

const GREENSLEEVES_MEASURES = [
  '6 [Am]',
  '3 [G] | 3 [Em]',
  '3 [Am] | 3 [E]',
  '6 A-',
  '1 [Am] las, | 1 my | 1 love, | 3',
  '1 [G] you | 1 do | 1 me | 3 wrong, to',
  '1 [F] cast | 1 me | 1 off | 3 dis-',
  '1 [E] cour- | 1 teous- | 1 ly. | 3',
]

const SCARBOROUGH_FAIR = `{t: Scarborough Fair}
{composer: Traditional}
{time: 3/4}
{capo: 7}
# The first verse.
{c: Verse 1}
[Am]Are you going to [G]Scarborough [Am]Fair?
[C]Parsley, [Am]sage, rose-[D]mary, and [Am]thyme. [*let ring]
`

const SCARBOROUGH_FAIR_MEASURES = [
  '1 [Am] Are | 1 you | 1 going | 1 to | 2',
  '2 [G] Scarborough | 2 | 2',
  '2 [Am] Fair? | 2 | 2',
  '2 [C] Parsley, | 2 | 2',
  '2 [Am] sage, | 2 rose- | 2',
  '2 [D] mary, | 2 and | 2',
  '2 [Am] thyme. | 2 | 2',
]

describe('chords written on a line over the words', () => {
  test('each chord is on the syllable its column stands over, in a measure of its own', () => {
    assert.deepEqual(written(AMAZING_GRACE), AMAZING_GRACE_MEASURES)
  })

  test('the title, the time, and the capo are taken from the lines before the music', () => {
    const { score } = read(AMAZING_GRACE)
    assert.equal(score.title, 'Amazing Grace')
    assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
    assert.equal(score.parts[0]?.capo, 2)
  })

  test('the part is a guitar in standard tuning with its tablature off', () => {
    const [part] = read(AMAZING_GRACE).score.parts
    assert.equal(part?.instrument, 'guitar')
    assert.deepEqual(part?.tuning, STANDARD_GUITAR_TUNING)
    assert.equal(part?.showTab, undefined)
  })

  test('the report says first that the measures and the rhythm are a guess', () => {
    assert.deepEqual(reported(AMAZING_GRACE), [
      GUESS,
      NO_MELODY,
      NO_KEY,
      'Lines of words before the music, such as the artist: dropped 1 in 1',
      'Section name “Verse 1”: dropped 1 in 1',
    ])
  })

  test('a key the text does not give is the one that fits the chords', () => {
    const [first] = read(AMAZING_GRACE).score.measures
    assert.deepEqual(first?.key, { fifths: 1, mode: 'major' })
  })

  test('a chord over a space is on the next word', () => {
    assert.deepEqual(written('   C\nOh   my love'), [
      '8 Oh',
      '4 [C] my | 4 love',
    ])
  })

  test('a chord with three spaces or more after it is played before the word', () => {
    assert.deepEqual(written('G      C\n    Oh my'), [
      '4 [G] | 4 Oh',
      '8 [C] my',
    ])
    assert.deepEqual(written('Em     C\n     Oh my'), [
      '4 [Em] | 4 Oh',
      '8 [C] my',
    ])
    assert.deepEqual(written('Em     C\n    Oh my'), ['8 [Em] Oh', '8 [C] my'])
  })

  test('a second chord over a word, and a chord past the last word, stand alone', () => {
    assert.deepEqual(written('G   D\neverlasting joy'), [
      '8 [G] everlasting',
      '4 [D] | 4 joy',
    ])
    assert.deepEqual(written('G        C\njoy'), ['8 [G] joy', '8 [C]'])
  })

  test('a repeat count after the words is told of, and is not sung', () => {
    const sheet = 'G       C\nla la   la   x2'
    assert.deepEqual(written(sheet), ['4 [G] la | 4 la', '8 [C] la'])
    assert.deepEqual(reported(sheet).slice(4), [
      'Repeat counts, such as “x2”: the music is written once: dropped 1 in 1',
    ])
  })

  test('words that start a section are not put under the chords before them', () => {
    const sheet = 'G  C\nChorus: la la'
    assert.deepEqual(written(sheet), ['8 [G]', '8 [C]', '4 la | 4 la'])
    assert.deepEqual(reported(sheet).slice(4), [
      'Section name “Chorus”: dropped 1 in 3',
    ])
  })
})

describe('chords written in brackets among the words', () => {
  test('each chord is on the syllable after it, and a bracket inside a word cuts it in two', () => {
    assert.deepEqual(written(SWING_LOW), SWING_LOW_MEASURES)
    assert.deepEqual(written(SCARBOROUGH_FAIR), SCARBOROUGH_FAIR_MEASURES)
  })

  test('ChordPro directives give the title, the composer, the key, the time, and the capo', () => {
    const swing = read(SWING_LOW).score
    assert.equal(swing.title, 'Swing Low, Sweet Chariot')
    assert.deepEqual(swing.measures[0]?.key, { fifths: 2, mode: 'major' })
    const fair = read(SCARBOROUGH_FAIR).score
    assert.equal(fair.title, 'Scarborough Fair')
    assert.equal(fair.composer, 'Traditional')
    assert.deepEqual(fair.measures[0]?.time, { beats: 3, beatType: 4 })
    assert.equal(fair.parts[0]?.capo, 7)
  })

  test('sections, comments, and notes in brackets are told of with their measure', () => {
    assert.deepEqual(reported(SWING_LOW), [
      GUESS,
      NO_MELODY,
      NO_TIME,
      'Section name “Chorus”: dropped 1 in 1',
    ])
    assert.deepEqual(reported(SCARBOROUGH_FAIR), [
      GUESS,
      NO_MELODY,
      NO_KEY,
      'Lines that are not sung, such as comments: dropped 1 in 1',
      'Section name “Verse 1”: dropped 1 in 1',
      'Notes in brackets that are not chord names: dropped 1 in 4',
    ])
  })

  test('a directive names a section by its label or its kind, and one with no place in the score is told of', () => {
    const sheet = [
      '{define: G base-fret 1 frets 3 2 0 0 0 3}',
      '{sov: label="Verse 2"}',
      '[G]Oh',
      '{eov}',
      '{chorus}',
    ]
    assert.deepEqual(reported(sheet.join('\n')).slice(4), [
      'ChordPro directives the score has no place for: dropped 1 in 1',
      'Section name “Verse 2”: dropped 1 in 1',
      'Section name “Chorus”: dropped 1 in 1',
    ])
  })

  test('a note in brackets at the start of a line is no section', () => {
    assert.deepEqual(written('[*softly][G]Oh my'), ['4 [G] Oh | 4 my'])
    assert.deepEqual(reported('[*softly][G]Oh my').slice(4), [
      'Notes in brackets that are not chord names: dropped 1 in 1',
    ])
  })

  test('a chord with another right after it, or with no word after it, stands alone', () => {
    assert.deepEqual(written('[G][D]Oh my [C]'), [
      '8 [G]',
      '4 [D] Oh | 4 my',
      '8 [C]',
    ])
  })
})

describe('lines of chords with no words', () => {
  test('each chord has a measure of its own', () => {
    assert.deepEqual(written('G  C  D/F#'), ['8 [G]', '8 [C]', '8 [D/F#]'])
    assert.deepEqual(written('[G] [C]'), ['8 [G]', '8 [C]'])
  })

  test('bar lines are kept, with the chords between two of them sharing the measure', () => {
    assert.deepEqual(written(GREENSLEEVES), GREENSLEEVES_MEASURES)
    assert.deepEqual(written('| G  C | D . . Em | Am  F  G |'), [
      '4 [G] | 4 [C]',
      '4 [D] | 2 | 2 [Em]',
      '2 [Am] | 2 [F] | 4 [G]',
    ])
  })

  test('a key and a section on the line of its chords are read, and a repeat count is told of', () => {
    const { score } = read(GREENSLEEVES)
    assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'minor' })
    assert.deepEqual(reported(GREENSLEEVES), [
      BARS_KEPT,
      NO_MELODY,
      'Section name “Intro”: dropped 1 in 1',
      'Repeat counts, such as “x2”: the music is written once: dropped 1 in 1',
      'Section name “Verse”: dropped 1 in 4',
    ])
  })

  test('a "%" is the measure before once more, and repeat signs are told of', () => {
    const sheet = '|: G  D | % | C :|'
    assert.deepEqual(written(sheet), [
      '4 [G] | 4 [D]',
      '4 [G] | 4 [D]',
      '8 [C]',
    ])
    assert.deepEqual(reported(sheet).slice(4), [
      'Repeat signs: dropped 2 in 1',
      '“%” signs, written out as the measure before: changed 1 in 1',
    ])
  })
})

describe('bar lines', () => {
  test('over words say which of them each measure has', () => {
    assert.deepEqual(
      written('| G      | C   D  | Am |\nOh my love come back to me'),
      [
        '2 [G] Oh | 2 my | 4 love',
        '4 [C] come | 4 [D] back',
        '4 [Am] to | 4 me',
      ],
    )
  })

  test('over fewer words leave measures with none', () => {
    const sheet = [
      '| Am            | C          | Am      |',
      'Shady Grove, my little love',
    ]
    assert.deepEqual(written(sheet.join('\n')), [
      '2 [Am] Shady | 2 Grove, | 4 my',
      '4 [C] little | 4 love',
      '8 [Am]',
    ])
  })

  test('with words before the first give those a measure of their own', () => {
    const sheet = [
      '        | G        | C',
      'Oh when the saints go marching in',
    ]
    assert.deepEqual(written(sheet.join('\n')), [
      '4 Oh | 4 when',
      '4 [G] the | 4 saints',
      '2 [C] go | 2 marching | 4 in',
    ])
  })

  test('hold more words than eighth notes in one measure', () => {
    assert.deepEqual(written('| G |\na b c d e f g h i | C'), [
      '0.5 [G] a | 0.5 b | 0.5 c | 0.5 d | 0.5 e | 0.5 f | 0.5 g | 0.5 h | 0.5 i | 0.5 C | 1 | 2',
    ])
  })

  test('with only beats or nothing between them are a measure on which the chord goes on', () => {
    assert.deepEqual(
      written('| G / / / | / / / / | C |    | D |\n| . . . . | Am | |'),
      ['8 [G]', '8', '8 [C]', '8', '8 [D]', '8', '8 [Am]'],
    )
  })

  test('with a "%" over words have the chords of the measure before', () => {
    const sheet = '| G   D   | %       |\nOh my love come back'
    assert.deepEqual(written(sheet), [
      '2 [G] Oh | 2 my | 4 [D] love',
      '4 [G] come | 4 [D] back',
    ])
    assert.deepEqual(reported(sheet), [
      BARS_KEPT,
      NO_MELODY,
      NO_TIME,
      NO_KEY,
      '“%” signs, written out as the measure before: changed 1 in 1',
    ])
  })

  test('among words with chords in brackets are kept and not sung', () => {
    assert.deepEqual(written('| [G]Oh my | [C]love | and [D]so |'), [
      '4 [G] Oh | 4 my',
      '8 [C] love',
      '4 and | 4 [D] so',
    ])
  })
})

describe('the guess at measures', () => {
  test('each chord has a measure of its own, however few or many words are on it', () => {
    assert.deepEqual(written('[G]Rise [D]and [Em]shine, my [C]friend'), [
      '8 [G] Rise',
      '8 [D] and',
      '4 [Em] shine, | 4 my',
      '8 [C] friend',
    ])
    assert.deepEqual(
      written('[G]one two three four five six seven eight nine ten'),
      [
        '1 [G] one two | 1 three four | 1 five six | 1 seven eight | 4 nine ten',
      ],
    )
  })

  test('up to three words before the first chord of a line are sung in the measure before', () => {
    assert.deepEqual(written('G\nhills\n    C\nand home'), [
      '4 [G] hills | 2 | 2 and',
      '8 [C] home',
    ])
    assert.deepEqual(written('G\nhills\n              C\nand so we go  home'), [
      '8 [G] hills',
      '2 and | 2 so | 2 we | 2 go',
      '8 [C] home',
    ])
    // With nothing before them, or after a measure with bar lines, they are a
    // measure.
    assert.deepEqual(written('    C\nand home'), ['8 and', '8 [C] home'])
    assert.deepEqual(written('| G |\nhills\n    C\nand home'), [
      '8 [G] hills',
      '8 and',
      '8 [C] home',
    ])
    assert.deepEqual(written('[G]a b c d e f g h\ni [C]j'), [
      '1 [G] a | 1 b | 1 c | 1 d | 1 e | 1 f | 1 g | 1 h i',
      '8 [C] j',
    ])
  })

  test('words that lead into the next line move no chord in the measure before', () => {
    assert.deepEqual(written('G  C\no  my\n   D\nso long'), [
      '8 [G] o',
      '4 [C] my | 2 | 2 so',
      '8 [D] long',
    ])
  })

  test('a chord written twice in a row has two measures, however it is written', () => {
    const two = ['8 [A]', '8 [A]']
    assert.deepEqual(written('A  A'), two)
    assert.deepEqual(written('[A] [A]'), two)
    assert.deepEqual(written('| A | A |'), two)
    assert.deepEqual(written('| A | % |'), two)
    assert.deepEqual(written('A / / / | / / / /'), ['8 [A]', '8'])
    assert.deepEqual(written('| A |   |'), ['8 [A]', '8'])
    assert.deepEqual(written('G    A    A\nOh   home'), [
      '8 [G] Oh',
      '8 [A] home',
      '8 [A]',
    ])
  })

  test('a line of words with no chords has measures of its own', () => {
    assert.deepEqual(written('G\nla la\nand so on'), [
      '4 [G] la | 4 la',
      '2 and | 2 so | 4 on',
    ])
  })
})

describe('a line of three chords held for four measures', () => {
  function filled(...lines: string[]) {
    return importGuitarText(lines.join('\n'), 'score', chordTones, {
      fillsPhrases: true,
    })
  }

  // The chord of each measure, "-" for one with none.
  function chords(...lines: string[]): string {
    return eventsOf(filled(...lines).score)
      .map((events) =>
        events.flatMap(({ chordSymbol }) => chordSymbol ?? []).join('+'),
      )
      .map((names) => names || '-')
      .join(' ')
  }

  function told(...lines: string[]): string[] {
    return filled(...lines).report.items.map(
      ({ what, outcome, count, firstMeasure }) =>
        `${outcome} ${count} in ${firstMeasure + 1}: ${what}`,
    )
  }

  test('has its last chord twice, with the words into the next line on the second', () => {
    assert.equal(chords('E  G  A'), 'E G A A')
    const { score } = filled(
      'E  G  A',
      '    E    G     A',
      'and over the hills',
    )
    assert.deepEqual(
      eventsOf(score)[3]?.map(
        ({ chordSymbol, lyrics }) => chordSymbol ?? lyrics?.[0]?.text,
      ),
      ['A', undefined, 'and'],
    )
  })

  test('is each half of a line that has the same three chords twice', () => {
    assert.equal(chords('E  G  A   E  G  A'), 'E G A A E G A A')
    assert.equal(chords('E  G  A   D  G  C'), 'E G A D G C')
  })

  test('is told by its own line, whatever else the sheet has', () => {
    const verse = ['E       G     A', 'Morning comes slowly']
    const held = 'E G A A'
    assert.equal(chords('| E | G | A | A |', ...verse), `E G A A ${held}`)
    assert.equal(chords(...verse, 'E'), `${held} E`)
    assert.equal(chords('E  G  A  G', ...verse), `E G A G ${held}`)
    assert.equal(chords('D  D', ...verse), `D D ${held}`)
  })

  test('is as written before a line of one chord that is none of the three, and that alone', () => {
    const verse = ['E       G     A', 'Morning comes slowly']
    const fourth = ['', '        D', 'over the hills']
    assert.equal(
      chords(...verse, ...fourth, ...verse, 'A', 'home', ...verse),
      'E G A D E G A A A E G A A',
    )
    assert.equal(chords(...verse, 'D  G'), 'E G A A D G')
    assert.equal(chords(...verse, '[Chorus]', 'D'), 'E G A A D')
    assert.equal(chords('[E]o [G]my [A]love', '[D]home'), 'E G A D')
    assert.deepEqual(told(...verse, ...fourth, ...verse).slice(0, 1), [
      'guessed 1 in 8: 1 measure is added to the 7 as written, which makes 8: a line of three chords is taken for four measures, its last chord held for two',
    ])
    assert.ok(
      told(...verse, ...fourth).includes(
        'changed 1 in 1: “E G A”: no chord of this line is held for a second measure, since the next line has a fourth chord alone, D',
      ),
    )
  })

  test('is as written where the line itself says how long its chords last, and that is told', () => {
    assert.equal(chords('| E | G | A |'), 'E G A')
    assert.equal(chords('E  A  A'), 'E A A')
    const said = told('E  G', '| E | G | A |', 'E  A  A')
    assert.deepEqual(said.slice(-2), [
      'changed 1 in 3: “E G A”: no chord of this line is held for a second measure, since it has bar lines',
      'changed 1 in 6: “E A A”: no chord of this line is held for a second measure, since it names a chord twice in a row',
    ])
    assert.ok(!said.some((item) => item.startsWith('guessed')))
  })

  test('is told of first, with how many measures it adds to those written', () => {
    assert.equal(
      told('E  G  A', '', 'E  G  A   E  G  A', '', 'E  G')[0],
      'guessed 3 in 4: 3 measures are added to the 11 as written, which makes 14: a line of three chords is taken for four measures, its last chord held for two',
    )
    assert.equal(
      told('E  G  A')[0],
      'guessed 1 in 4: 1 measure is added to the 3 as written, which makes 4: a line of three chords is taken for four measures, its last chord held for two',
    )
  })

  test('has the measures it adds marked unsure until they are changed or passed', () => {
    const { score } = filled('E  G  A', 'E  G  A')
    const unsure = (marked: Score) =>
      unsureOfTakes(marked).map(({ measure }) => measure + 1)
    assert.deepEqual(unsure(score), [4, 8])
    assert.deepEqual(
      unsure(clearUnsure(score, [{ part: 0, staff: 0, measure: 3 }])),
      [8],
    )
    const second = { part: 0, staff: 0, measure: 7, voice: 0, event: 0 }
    assert.deepEqual(unsure(setChordSymbol(score, second, 'D')), [4])
    assert.deepEqual(unsure(read('E  G  A').score), [])
  })
})

describe('the names of sections', () => {
  test('are not sung, however they are written', () => {
    const names = [
      'Instrumental:',
      '(Chorus)',
      'Repeat Chorus',
      'Break',
      'Tag:',
      'Hook',
      'Verse One',
      'VERSE II',
      'Pre Chorus 2',
      'End',
    ]
    const sheet = names.flatMap((name) => [name, 'G', 'la']).join('\n')
    assert.deepEqual(
      written(sheet),
      names.map(() => '8 [G] la'),
    )
    assert.deepEqual(
      reported(sheet).slice(4),
      [
        'Instrumental',
        'Chorus',
        'Repeat Chorus',
        'Break',
        'Tag',
        'Hook',
        'Verse One',
        'VERSE II',
        'Pre Chorus 2',
        'End',
      ].map(
        (name, index) => `Section name “${name}”: dropped 1 in ${index + 1}`,
      ),
    )
  })

  test('are words when more words follow on the line', () => {
    assert.deepEqual(written('G\nBreak my heart\nG\nHook and line'), [
      '2 [G] Break | 2 my | 4 heart',
      '2 [G] Hook | 2 and | 4 line',
    ])
  })
})

describe('what the lines before the music say', () => {
  test('a key in words, and a tuning', () => {
    const sheet = (line: string) => read(`${line}\n\nG  D`).score
    assert.deepEqual(sheet('Key: F#m').measures[0]?.key, {
      fifths: 3,
      mode: 'minor',
    })
    assert.deepEqual(sheet('Key of Bb').measures[0]?.key, {
      fifths: -2,
      mode: 'major',
    })
    assert.deepEqual(
      sheet('Tuning: Drop D').parts[0]?.tuning,
      [38, 45, 50, 55, 59, 64],
    )
  })

  test('a directive and a key named after what every object has are not known', () => {
    assert.deepEqual(reported('{constructor}\n{toString: x}\nG').slice(4), [
      'ChordPro directives the score has no place for: dropped 2 in 1',
    ])
    const { score } = read('Key: C constructor\n\nG')
    assert.deepEqual(score.measures[0]?.key, { fifths: 0, mode: 'major' })
  })

  test('a score whose text gives no title has an empty one', () => {
    assert.equal(read('G  D').score.title, '')
  })

  test('words after a section name are sung, though no chord has come yet', () => {
    const sheet = 'My Song\n\n[Verse]\nSung alone here\nG\nla'
    assert.equal(read(sheet).score.title, 'My Song')
    assert.deepEqual(written(sheet), ['2 Sung | 2 alone | 4 here', '8 [G] la'])
  })
})

describe('messy text', () => {
  test('Windows line endings and trailing spaces change nothing', () => {
    assert.deepEqual(
      written(AMAZING_GRACE.replaceAll('\n', '  \r\n')),
      AMAZING_GRACE_MEASURES,
    )
  })

  test('a blank line after every line changes nothing', () => {
    assert.deepEqual(
      written(AMAZING_GRACE.replaceAll('\n', '\n\n')),
      AMAZING_GRACE_MEASURES,
    )
  })

  test('tab characters stand for the spaces a text editor shows', () => {
    assert.deepEqual(written('G\t\tC\nA long way from\thome'), [
      '2 [G] A | 2 long | 2 way | 2 from',
      '8 [C] home',
    ])
  })

  test('"A" and "Am" at the start of a line of words are words', () => {
    const sheet = ['G           D', 'A long time ago', 'Am   C', 'Am I the one']
    assert.deepEqual(written(sheet.join('\n')), [
      '2 [G] A | 2 long | 4 time',
      '8 [D] ago',
      '4 [Am] Am | 4 I',
      '4 [C] the | 4 one',
    ])
  })

  test('a line that is half chords is chords when it has more of them than other words', () => {
    assert.deepEqual(written('C  G  Am  (let ring)  F'), [
      '8 [C]',
      '8 [G]',
      '8 [Am]',
      '8 [F]',
    ])
    assert.deepEqual(reported('C  G  Am  (let ring)  F').slice(4), [
      'Words on a line of chords, such as “(hold)”: dropped 1 in 1',
    ])
    assert.deepEqual(written('G\nla\nA man walked in'), [
      '8 [G] la',
      '2 A | 2 man | 2 walked | 2 in',
    ])
  })

  test('a chord the app does not know, and "N.C.", are kept as they are written', () => {
    assert.deepEqual(written('G  Dadd4  N.C.  C2'), [
      '8 [G]',
      '8 [Dadd4]',
      '8 [N.C.]',
      '8 [C2]',
    ])
  })
})

// What the text is refused with.
function refusal(text: string): string {
  try {
    read(text)
  } catch (error) {
    if (error instanceof TabError) return error.message
    throw error
  }
  return 'It was read.'
}

describe('text that is no chord sheet is refused in words', () => {
  test('nothing at all', () => {
    assert.equal(
      refusal(' \n '),
      'There is no text here. Paste a tab, or words with chords over them.',
    )
  })

  test('words with no chords, and bytes that are no text', () => {
    const noChords =
      'There are no chords in this text. A chord sheet has chord names, such as G or Am7, on a line over the words or in brackets among them, and a tab has a line of dashes for each string.'
    assert.equal(
      refusal('Dear Sir,\n\nI write to you about the weather.'),
      noChords,
    )
    assert.equal(refusal('\u0000\u0001\u00ff\ufffd\n'.repeat(200)), noChords)
  })

  test('more than a chord sheet can hold', () => {
    assert.equal(
      refusal('x'.repeat(600_000)),
      'The text is too long to be one song.',
    )
    assert.equal(
      refusal('G\n'.repeat(10_001)),
      'The chord sheet is too long: it has 10001 measures.',
    )
    assert.equal(
      refusal('G C '.repeat(120_000)),
      'The chord sheet is too long: it has 240000 measures.',
    )
  })

  test('odd pieces of a sheet are read or refused, and never throw anything else', () => {
    const pieces = [
      '[',
      '[G',
      'G]',
      '[]',
      '[[[[G]]]]',
      '{',
      '{}',
      '{:}\nG',
      '{time: 0/0}\nG',
      '{time: 16/16}\nG\nla la la la la la la la la la la la la la la la la',
      '{capo: 99}\nG',
      '{key: H}\nG',
      '| | |',
      '%',
      '% G %',
      'G -- C',
      'x2',
      '(x2)\nG',
      '-\nG\n-- - ---',
      'Key:\nCapo\nG',
      'G\n\ud800\u0000',
      '[G]-[C]--[D]a-[Em]-b',
    ]
    for (const piece of pieces) {
      let score: Score | undefined
      try {
        score = read(piece).score
      } catch (error) {
        assert.ok(error instanceof TabError, `${piece} threw ${String(error)}`)
      }
      if (score) assert.deepEqual(unevenMeasures(score), [], piece)
    }
  })
})

const SHEETS = [
  {
    text: AMAZING_GRACE,
    chords: ['G', 'C', 'G', 'D', 'G', 'C', 'G', 'Em', 'D', 'G'],
    words:
      'Amazing grace, how sweet the sound, That saved a wretch like me. I once was lost, but now am found, Was blind, but now I see.',
  },
  {
    text: SWING_LOW,
    chords: ['D', 'G', 'D', 'D', 'A7'],
    words: "Swing low, sweet chariot, Comin' for to carry me home.",
  },
  {
    text: GREENSLEEVES,
    chords: ['Am', 'G', 'Em', 'Am', 'E', 'Am', 'G', 'F', 'E'],
    words: 'Alas, my love, you do me wrong, to cast me off discourteously.',
  },
  {
    text: SCARBOROUGH_FAIR,
    chords: ['Am', 'G', 'Am', 'C', 'Am', 'D', 'Am'],
    words:
      'Are you going to Scarborough Fair? Parsley, sage, rosemary, and thyme.',
  },
]

test('every chord and every word of a sheet is in the score once, in order, on rests that fill their measures', () => {
  for (const { text, chords, words } of SHEETS) {
    const { score } = read(text)
    const events = eventsOf(score).flat()
    assert.deepEqual(
      events.flatMap(({ chordSymbol }) => chordSymbol ?? []),
      chords,
    )
    const sung = events
      .flatMap(({ lyrics }) => lyrics ?? [])
      .map(({ text: syllable, hyphenAfter }) =>
        hyphenAfter ? syllable : `${syllable} `,
      )
    assert.equal(sung.join('').trim(), words)
    assert.ok(events.every(({ notes }) => notes.length === 0))
    assert.deepEqual(unevenMeasures(score), [])
  }
})

describe('a text of either kind', () => {
  const MIXED = `[Verse]
G                   C
e|-3---3---3---3---|-0---0---0---0---|
B|-----------------|-----------------|
G|-----------------|-----------------|
D|-----------------|-----------------|
A|-----------------|-----------------|
E|-----------------|-----------------|
Amazing grace, how sweet the sound
`

  test('with rows of strings is read as a tab, its chord names over the frets', () => {
    const { score } = read(MIXED)
    assert.deepEqual(reported(MIXED), [
      'Rhythm: a text tab does not say how long its notes last, so their lengths are a guess from how they are spaced: changed 8 in 1',
      NO_TIME,
      'Key signature: a tab has none, so the one that fits the notes best: changed 1 in 1',
      'Section name “Verse”: dropped 1 in 1',
      'Lines of words, such as lyrics and comments: dropped 1 in 2',
    ])
    assert.equal(score.parts[0]?.showTab, true)
    assert.deepEqual(
      eventsOf(score).map((events) =>
        events.map(({ notes, chordSymbol }) => [notes.length, chordSymbol]),
      ),
      [
        [
          [1, 'G'],
          [1, undefined],
          [1, undefined],
          [1, undefined],
        ],
        [
          [1, 'C'],
          [1, undefined],
          [1, undefined],
          [1, undefined],
        ],
      ],
    )
  })

  test('with no strings is read as a chord sheet', () => {
    const { score } = read(SWING_LOW)
    assert.equal(score.parts[0]?.showTab, undefined)
    assert.equal(score.measures.length, 6)
  })

  test('a chord sheet is told from other text, for a paste', () => {
    assert.equal(holdsChordSheet(AMAZING_GRACE, chordTones), true)
    assert.equal(holdsChordSheet(SWING_LOW, chordTones), true)
    assert.equal(holdsChordSheet('Dear Sir\n\n-----\n', chordTones), false)
    assert.equal(holdsChordSheet('x'.repeat(600_000), chordTones), false)
  })
})
