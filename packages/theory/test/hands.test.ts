import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  NO_SHARPS_OR_FLATS,
  odeToJoy,
  pitchFromMidi,
  SCHEMA_VERSION,
  STANDARD_GUITAR_TUNING,
  tabPositions,
  type DurationBase,
  type Event,
  type Finger,
  type Legato,
  type Note,
  type Score,
  type Step,
} from '@gakufu/core'
import {
  guitarHands,
  pianoHands,
  pitchClassName,
  staffMoments,
  type Guitar,
  type HandPlace,
} from '../src/index.ts'

const STANDARD: Guitar = { tuning: STANDARD_GUITAR_TUNING, capo: 0 }

function scoreOf(instrument: 'guitar' | 'piano', measures: Event[][][]): Score {
  return {
    id: 'passage',
    schemaVersion: SCHEMA_VERSION,
    title: 'A passage',
    parts: [
      {
        instrument,
        staves: [
          {
            measures: measures.map((voices) => ({
              clef: instrument === 'guitar' ? 'treble8vb' : 'treble',
              voices: voices.map((events) => ({ events })),
            })),
          },
        ],
      },
    ],
    measures: measures.map(() => ({
      time: { beats: 4, beatType: 4 },
      key: { fifths: 0, mode: 'major' },
    })),
  }
}

// Notes one after another, each written as its string and its fret: "5:0 4:2".
// Those joined by "+" are struck together, "-" is a rest, and a finger the
// score gives follows in parentheses.
function picked(
  text: string,
  base: DurationBase = 'eighth',
  { tuning, capo }: Guitar = STANDARD,
): Event[] {
  return text.split(' ').map((struck) => ({
    duration: { base, dots: 0 },
    notes: [...struck.matchAll(/(\d):(\d+)(?:\((\d)\))?/g)].map(
      ([, string, fret, finger]): Note => ({
        ...pitchFromMidi(
          (tuning[tuning.length - Number(string)] ?? 0) + capo + Number(fret),
          NO_SHARPS_OR_FLATS,
        ),
        string: Number(string),
        fret: Number(fret),
        ...(finger && { finger: Number(finger) as Finger }),
      }),
    ),
  }))
}

function under(symbol: string, events: Event[]): Event[] {
  return events.map((event, index) =>
    index === 0 ? { ...event, chordSymbol: symbol } : event,
  )
}

// Each string from the lowest: its frets, or x where the hand has none.
function frets(places: HandPlace[]): string {
  return [6, 5, 4, 3, 2, 1]
    .map((string) =>
      places
        .filter((place) => place.string === string)
        .map(({ fret }) => fret)
        .join('-'),
    )
    .map((onString) => onString || 'x')
    .join(' ')
}

function fingers(places: HandPlace[]): string {
  return places
    .toSorted((a, b) => b.string - a.string || a.fret - b.fret)
    .map(({ finger }) => finger ?? 0)
    .join(' ')
}

// Each shape's measure, counted from 1, its frets, and its name, which is in
// parentheses where it is worked out.
function shapes(score: Score, guitar = STANDARD): string[] {
  return handsIn(score, guitar).map(({ measure, places, chord }) => {
    const name = chord && (chord.isWritten ? chord.name : `(${chord.name})`)
    return [`${measure + 1}:`, frets(places), name].filter(Boolean).join(' ')
  })
}

function handsIn(score: Score, guitar = STANDARD) {
  const staff = { part: 0, staff: 0 }
  return guitarHands(
    staffMoments(score, staff, 0, score.measures.length),
    guitar,
  )
}

test('the A minor study is one shape a measure, the first of them x02210', () => {
  assert.deepEqual(shapes(guitarStudy()), [
    '1: x 0 2 2 1 0 (Am)',
    '2: x 3 2 0 1 0 (C)',
    '3: 3 x 0 0 0 3 (G)',
    '4: 0 x 2 0 0 0 (Em)',
    '5: x 0 2 2 1 0 (Am)',
    '6: x 3 2 0 1 0 (C)',
    '7: 3 x 0 0 0 3 (G)',
    '8: x 0 2 2 1 0 (Am)',
  ])
  assert.equal(fingers(handsIn(guitarStudy())[0]?.places ?? []), '0 2 3 1 0')
})

test('a melody along the strings is one shape while it stays in four frets, and another once it leaves them', () => {
  const score = scoreOf('guitar', [
    [picked('2:1 2:3 1:0 1:1 1:3 1:1 1:0 2:3')],
    [picked('2:5 2:6 2:8 1:5 1:7 1:8 1:12 1:10')],
  ])
  assert.deepEqual(shapes(score), [
    '1: x x x x 1-3 0-1-3',
    '2: x x x x 5-6-8 5-7-8',
    '2: x x x x x 10-12',
  ])
  assert.deepEqual(
    handsIn(score).map(({ places }) => fingers(places)),
    ['1 3 0 1 3', '1 2 4 1 3 4', '1 3'],
  )
})

test('a bass that moves under an arpeggio starts a new shape at each of its notes', () => {
  const score = scoreOf('guitar', [
    [picked('5:3 3:0 2:1 3:0 5:2 3:0 2:1 3:0')],
    [picked('5:0 4:2 3:2 2:1 1:0 2:1 3:2 4:2')],
    [picked('6:3 4:2 3:2 2:1 1:0 2:1 3:2 4:2')],
  ])
  assert.deepEqual(shapes(score), [
    '1: x 3 x 0 1 x',
    '1: x 2 x 0 1 x',
    '2: x 0 2 2 1 0 (Am)',
    '3: 3 x 2 2 1 0 (Am7/G)',
  ])
  assert.equal(handsIn(score)[1]?.at.event, 4)
})

test('open strings ring among fretted ones without counting in the reach of the hand', () => {
  const score = scoreOf('guitar', [[picked('5:0 4:7 3:5 2:5 1:0 2:5 3:5 4:7')]])
  assert.deepEqual(shapes(score), ['1: x 0 7 5 5 0 (Am)'])
})

test('a hand that moves in the middle of a measure moves on the beat', () => {
  // The first two notes of the second chord are in the first one too.
  const score = scoreOf('guitar', [[picked('6:0 4:2 3:0 2:0 4:2 2:1 3:2 1:0')]])
  const [first, second] = handsIn(score)
  assert.equal(frets(first?.places ?? []), '0 x 2 0 0 x')
  assert.equal(frets(second?.places ?? []), 'x x 2 2 1 0')
  assert.equal(second?.at.event, 4)
})

test('a chord held over barlines is one shape, whatever part of it each measure has', () => {
  const measures = [
    [picked('5:0+4:2+3:2+2:1+1:0', 'whole')],
    [picked('5:0 3:2 2:1 3:2', 'quarter')],
  ]
  assert.deepEqual(shapes(scoreOf('guitar', measures)), ['1: x 0 2 2 1 0 (Am)'])
})

test('under a chord symbol the hand holds the whole of the chord, over a barline too', () => {
  const score = scoreOf('guitar', [
    [under('Am', picked('5:0 4:2', 'half'))],
    [picked('2:1 1:0', 'half')],
    [under('G', picked('6:3 2:0', 'half'))],
  ])
  assert.deepEqual(shapes(score), ['1: x 0 2 2 1 0 Am', '3: 3 2 0 0 0 3 G'])
})

test('a chord symbol with no notes under it has its usual shape', () => {
  const score = scoreOf('guitar', [
    [under('F', picked('-', 'whole'))],
    [under('C', picked('-', 'whole'))],
  ])
  assert.deepEqual(shapes(score), ['1: 1 3 3 2 1 1 F', '2: x 3 2 0 1 0 C'])
})

test('a melody under a chord symbol is held as it is written, and the symbol keeps its own shape', () => {
  const score = scoreOf('guitar', [
    [under('C', picked('2:3 1:0 1:1 1:3', 'quarter'))],
  ])
  const [hand] = handsIn(score)
  assert.deepEqual(shapes(score), ['1: x x x x 3 0-1-3 C'])
  assert.equal(frets(hand?.chord?.places ?? []), 'x 3 2 0 1 0')
})

test('a bass note left ringing is held in every shape over it', () => {
  const score = scoreOf('guitar', [
    [picked('1:3 1:1 1:0 2:3', 'quarter'), picked('5:3', 'whole')],
  ])
  assert.deepEqual(shapes(score), [
    '1: x 3 x x x 3',
    '1: x 3 x x x 1',
    '1: x 3 x x 3 0',
  ])
})

test('a finger the score gives is kept, and one worked out goes where that finger is taken', () => {
  const score = scoreOf('guitar', [[picked('6:3(3) 4:0 3:0 2:0 1:3(4) 2:0')]])
  assert.equal(fingers(handsIn(score)[0]?.places ?? []), '3 0 0 0 4')
  const other = scoreOf('guitar', [[picked('5:3 4:2 3:0 2:1(2) 1:0 2:1')]])
  assert.equal(fingers(handsIn(other)[0]?.places ?? []), '3 0 0 2 0')
})

test('with a capo a shape is named as it sounds, and a symbol names it as it is written', () => {
  const capo: Guitar = { ...STANDARD, capo: 2 }
  const am = '5:0 4:2 3:2 2:1 1:0 2:1 3:2 4:2'
  assert.deepEqual(
    shapes(scoreOf('guitar', [[picked(am, 'eighth', capo)]]), capo),
    ['1: x 0 2 2 1 0 (Bm)'],
  )
  assert.deepEqual(
    shapes(
      scoreOf('guitar', [[under('Am', picked(am, 'eighth', capo))]]),
      capo,
    ),
    ['1: x 0 2 2 1 0 Am'],
  )
})

function keys(
  score: Score,
  staff: number,
  from = 0,
  to = score.measures.length,
): string[] {
  const hands = pianoHands(score, { part: 0, staff }, from, to)
  return hands.map((hand) =>
    [
      `${hand.measure + 1}:`,
      ...hand.keys.map(
        ({ pitch, finger }) =>
          `${pitchClassName(pitch)}${pitch.octave}(${finger ?? 'none'})`,
      ),
    ].join(' '),
  )
}

// Quarter notes for the piano, "C4" or "F#4", or with its finger "C4(1)", and
// those struck together joined by "+". "-" is a rest.
function played(text: string): Event[] {
  return text.split(' ').map((struck) => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [...struck.matchAll(/([A-G])(#?)(\d)(?:\((\d)\))?/g)].map(
      ([, step, sharp, octave, finger]): Note => ({
        step: step as Step,
        alter: sharp ? 1 : 0,
        octave: Number(octave),
        ...(finger && { finger: Number(finger) as Finger }),
      }),
    ),
  }))
}

test('the melody of Ode to Joy stays in one position until it goes under it, and each chord has its usual fingers', () => {
  assert.deepEqual(keys(odeToJoy(), 0), [
    '1: C4(1) D4(2) E4(3) F4(4) G4(5)',
    '12: G3(1) D4(2) E4(3) F4(4) G4(5)',
    '15: C4(1) D4(2) E4(3)',
  ])
  assert.deepEqual(keys(odeToJoy(), 1, 0, 3), [
    '1: C3(5) E3(3) G3(1)',
    '2: B2(5) D3(3) G3(1)',
    '3: C3(5) E3(3) G3(1)',
  ])
})

test('a piano chord played note by note is one position, fingered as the chord is', () => {
  const score = scoreOf('piano', [
    [played('C4 E4 G4 C5')],
    [played('A4 C5 E5 A5')],
  ])
  assert.deepEqual(keys(score, 0), [
    '1: C4(1) E4(2) G4(3) C5(5)',
    '2: A4(1) C5(2) E5(3) A5(5)',
  ])
})

test('a piano’s fingers are the score’s own where it gives them', () => {
  const score = scoreOf('piano', [[played('E4(1) F4 G4 A4(4)')]])
  assert.deepEqual(keys(score, 0), ['1: E4(1) F4(2) G4(3) A4(4)'])
  const crossed = scoreOf('piano', [[played('E4 F4(1) G4 A4')]])
  assert.deepEqual(keys(crossed, 0), ['1: E4(2)', '1: F4(1) G4(3) A4(4)'])
})

test('chords that follow one another are held so that the hand goes on well to the next', () => {
  const score = scoreOf('piano', [
    [played('D4+G4+B4 D4+G4+B4 F#4+B4 F#4+B4')],
    [played('D4+G4+B4 - F#4+B4 -')],
    [played('F#3+B3+D#4 F#3+B3+D#4 - -')],
  ])
  assert.deepEqual(keys(score, 0), [
    '1: D4(1) G4(3) B4(5)',
    '1: F#4(1) B4(3)',
    '2: D4(1) G4(3) B4(5)',
    '2: F#4(1) B4(3)',
    '3: F#3(1) B3(3) D#4(5)',
  ])
})

test('a scale is a position up to where the thumb goes under, and another from there', () => {
  const score = scoreOf('piano', [
    [played('C4 D4 E4 F4')],
    [played('G4 A4 B4 C5')],
  ])
  assert.deepEqual(keys(score, 0), [
    '1: C4(1) D4(2) E4(3)',
    '1: F4(1) G4(2) A4(3) B4(4) C5(5)',
  ])
})

test('a chord that one hand can’t reach is a position with no fingers', () => {
  const score = scoreOf('piano', [[played('C4+E4+G4 C4+E4+G5 C4+E4+G4 -')]])
  assert.deepEqual(keys(score, 0), [
    '1: C4(1) E4(3) G4(5)',
    '1: C4(none) E4(none) G5(none)',
    '1: C4(1) E4(3) G4(5)',
  ])
})

test('a note tied over the barline keeps its finger while the melody moves on', () => {
  const held = (tieToNext: boolean): Event[] =>
    played('C4').map(({ notes }) => ({
      duration: { base: 'whole', dots: 0 },
      notes: notes.map((note) => ({ ...note, tieToNext })),
    }))
  const score = scoreOf('piano', [
    [held(true), played('E4 F4 G4 A4')],
    [held(false), played('G4 F4 E4 D4')],
  ])
  for (const position of keys(score, 0)) assert.match(position, /: C4\(1\) /)
})

test('the positions of some measures go on from the music before them and toward the music after', () => {
  const score = scoreOf(
    'piano',
    ['C4 D4 E4 F4', 'G4 A4 B4 C5', 'D5 E5 F5 G5', 'A5 B5 C6 -'].map((notes) => [
      played(notes),
    ]),
  )
  assert.deepEqual(keys(score, 0, 2, 3), ['3: D5(2) E5(3)', '3: F5(1) G5(2)'])
})

test('a guitar’s fingers say nothing of a piano’s', () => {
  const score = scoreOf('guitar', [[picked('2:1(1) 2:3(3) 1:0(0) 1:1(1)')]])
  assert.deepEqual(keys(score, 0), ['1: C4(1) D4(2) E4(3) F4(4)'])
})

// Gives events their marks, in order.
function withMarks(events: Event[], marks: Partial<Event>[]): Event[] {
  return events.map((event, index) => ({ ...event, ...marks[index] }))
}

test('grace notes, ornaments, tremolos, arpeggios, and glissandos leave a guitar’s shapes as their notes make them', () => {
  // The small notes are at the twelfth fret, far from every shape.
  const far = { step: 'E', alter: 0, octave: 5 } as const
  const score = scoreOf('guitar', [
    [
      withMarks(picked('5:0 4:2 3:2 2:1 1:0 2:1 3:2 4:2'), [
        { grace: { pitches: [far], slashed: true } },
        { ornament: { kind: 'trill', line: true } },
        { tremolo: 3 },
        { glissando: 'straight' },
        { ornament: { kind: 'turn', alter: 1 }, breakAfter: 'breath' },
      ]),
    ],
    [
      [
        ...withMarks(picked('5:3+4:2+3:0+2:1+1:0', 'half'), [
          { arpeggio: 'down', grace: { pitches: [far] } },
        ]),
        ...withMarks(picked('2:1 1:0', 'quarter'), [{ tremoloToNext: 2 }]),
      ],
    ],
  ])
  assert.deepEqual(shapes(score), ['1: x 0 2 2 1 0 (Am)', '2: x 3 2 0 1 0 (C)'])
})

test('grace notes, ornaments, tremolos, arpeggios, and glissandos leave a piano’s position as its notes make it', () => {
  const score = scoreOf('piano', [
    [
      withMarks(played('C4 E4 G4 C5'), [
        { grace: { pitches: [{ step: 'B', alter: 0, octave: 2 }] } },
        { ornament: { kind: 'trill' }, glissando: 'wavy' },
        { tremoloToNext: 3 },
      ]),
    ],
    [
      withMarks(played('A4+C5+E5+A5'), [
        { arpeggio: 'up', tremolo: 1, ornament: { kind: 'mordent' } },
      ]),
    ],
  ])
  assert.deepEqual(keys(score, 0), [
    '1: C4(1) E4(2)',
    '1: G4(1) C5(5)',
    '2: A4(1) C5(2) E5(3) A5(5)',
  ])
})

// Gives the first note of an event how a finger goes on from it.
function leading(events: Event[], ways: (Legato | undefined)[]): Event[] {
  return events.map((event, index) => {
    const legato = ways[index]
    return {
      ...event,
      notes: event.notes.map((note) => ({
        ...note,
        ...(legato && { legato }),
      })),
    }
  })
}

test('a note that is hammered on, pulled off, or slid to belongs to the shape it is reached from, where one hand holds both', () => {
  // A C chord whose fourth string is hammered on, and an A minor whose second
  // string is hammered off its chord and back.
  const chords = scoreOf('guitar', [
    [
      under(
        'C',
        leading(picked('5:3 4:0 4:2 3:0 2:1 1:0 2:1 3:0'), [
          undefined,
          'hammerOn',
        ]),
      ),
    ],
    [
      under(
        'Am',
        leading(picked('5:0 4:2 3:2 2:1 2:3 2:1 3:2 4:2'), [
          undefined,
          undefined,
          undefined,
          'hammerOn',
          'pullOff',
        ]),
      ),
    ],
  ])
  assert.deepEqual(shapes(chords), [
    '1: x 3 0-2 0 1 0 C',
    '2: x 0 2 2 1-3 0 Am',
  ])
  // Two strings with two frets each, and a finger for each fret.
  const run = scoreOf('guitar', [
    [leading(picked('3:5 3:7 2:5 2:7'), ['hammerOn', undefined, 'slide'])],
  ])
  assert.deepEqual(shapes(run), ['1: x x x 5-7 5-7 x'])
  assert.equal(fingers(handsIn(run)[0]?.places ?? []), '1 3 1 3')
  // A finger that goes on over the barline is still in the shape before it.
  const over = scoreOf('guitar', [
    [leading(picked('3:5', 'whole'), ['hammerOn'])],
    [picked('3:7 2:12', 'half')],
  ])
  assert.deepEqual(shapes(over), ['1: x x x 5-7 x x', '2: x x x x 12 x'])
})

test('a slide farther than a hand reaches goes to another shape', () => {
  const score = scoreOf('guitar', [
    [leading(picked('3:2 3:9', 'half'), ['slide'])],
  ])
  assert.deepEqual(shapes(score), ['1: x x x 2 x x', '1: x x x 9 x x'])
})

test('the two notes of a tremolo between them are one shape of a guitar and one position of a piano, however far apart', () => {
  const between = (events: Event[]) => withMarks(events, [{ tremoloToNext: 3 }])
  const onGuitar = scoreOf('guitar', [
    [between(picked('6:1 1:9 1:9 1:9', 'quarter'))],
  ])
  assert.equal(shapes(onGuitar)[0], '1: 1 x x x x 9')
  assert.equal(shapes(onGuitar).length, 1)
  const onPiano = scoreOf('piano', [[between(played('C4 E5'))]])
  assert.equal(keys(onPiano, 0).length, 1)
})

test('a piano’s chords are on a guitar’s neck as one hand holds them, each with its fingers and its name', () => {
  const score = scoreOf('piano', [
    [played('C4+E4+G4 F4+A4+C5 G4+B4+D5 A3+C4+E4')],
  ])
  assert.deepEqual(shapes(score), [
    '1: x x x 5 5 3 (C)',
    '1: x x x 10 10 8 (F)',
    '1: x x x 12 12 10 (G)',
    '1: x x x 2 1 0 (Am)',
  ])
  assert.deepEqual(
    handsIn(score).map(({ places }) => fingers(places)),
    ['3 4 1', '3 4 1', '3 4 1', '3 1 0'],
  )
})

test('two voices struck together are one hand’s, and a note both have is one string', () => {
  // The first two notes are lowest on one string, each by itself.
  const score = scoreOf('piano', [
    [played('C4 E4 C4 F4'), played('B3 E4 A3 D4')],
  ])
  assert.deepEqual(shapes(score), [
    '1: x x x 4 1 0 (Cmaj7/B)',
    '1: x x x 2 1 x',
    '1: x x x x 3 1',
  ])
  assert.ok(handsIn(score).every((hand) => !hand.isBeyondHand))
})

test('notes that no hand can hold together have no fingers and no name, and are marked so', () => {
  const [held, beyond] = handsIn(
    scoreOf('piano', [[played('C4+E4+G4 F2+A4+C6')]]),
  )
  assert.equal(held?.isBeyondHand, undefined)
  assert.equal(beyond?.isBeyondHand, true)
  assert.equal(beyond?.chord, undefined)
  assert.equal(fingers(beyond?.places ?? []), '0 0 0')
  // So are frets the score gives itself.
  const [written] = handsIn(scoreOf('guitar', [[picked('6:1+1:9')]]))
  assert.equal(written?.isBeyondHand, true)
  assert.equal(fingers(written?.places ?? []), '0 0')
})

test('a note beside one that a finger goes on to is where the tablature has it', () => {
  // Alone, the C would be on the second string.
  const c4 = { step: 'C', alter: 0, octave: 4 } as const
  const [first, second] = picked('2:5 2:7')
  assert.ok(first && second)
  const score = scoreOf('guitar', [
    [
      [
        ...leading([first], ['hammerOn']),
        { ...second, notes: [c4, ...second.notes] },
      ],
    ],
  ])
  assert.deepEqual(
    tabPositions([c4, ...second.notes], STANDARD_GUITAR_TUNING),
    [
      { string: 3, fret: 5 },
      { string: 2, fret: 7 },
    ],
  )
  assert.deepEqual(shapes(score), ['1: x x x 5 5-7 x'])
})

test('a finger that goes on from a chord held at a stretch leaves a finger for each of its frets', () => {
  const hammered = scoreOf('guitar', [
    [leading(picked('4:5+1:9 4:7'), ['hammerOn'])],
  ])
  assert.deepEqual(shapes(hammered), ['1: x x 5-7 x x 9'])
  assert.equal(fingers(handsIn(hammered)[0]?.places ?? []), '1 3 4')
  const pulled = scoreOf('guitar', [
    [leading(picked('4:9+1:10 4:6'), ['pullOff'])],
  ])
  assert.deepEqual(shapes(pulled), ['1: x x 6-9 x x 10'])
  assert.equal(fingers(handsIn(pulled)[0]?.places ?? []), '1 3 4')
})

test('rests under chord symbols are no position of a piano’s hand', () => {
  const score = scoreOf('piano', [
    [under('C', picked('-', 'whole'))],
    [played('C4 E4 G4 C5')],
  ])
  assert.deepEqual(keys(score, 0), ['2: C4(1) E4(2) G4(3) C5(5)'])
  const onlyRests = scoreOf('piano', [[under('C', picked('-', 'whole'))]])
  assert.deepEqual(keys(onlyRests, 0), [])
})
