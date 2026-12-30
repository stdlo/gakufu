import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  alterNotes,
  deleteEvents,
  eventAt,
  exportMidi,
  exportMusicXml,
  importMidi,
  importMusicXml,
  legatoSlurs,
  legatoTarget,
  newScore,
  performScore,
  repitchNote,
  scoreFromFile,
  ScoreFileError,
  scoreToFile,
  setBend,
  setGraceNotes,
  setInstrument,
  setLegato,
  setNotes,
  setSlideIn,
  setSlideOut,
  settleLegatos,
  setTremolo,
  soundedNotes,
  TICKS_PER_QUARTER,
  toggleSlur,
  transposeEvents,
  transposeScoreBy,
  voiceAt,
  writeEvents,
  type Bend,
  type DurationBase,
  type Event,
  type EventRef,
  type Legato,
  type Note,
  type Score,
} from '../src/index.ts'

const START = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
const at = (event: number, measure = 0): EventRef => ({
  part: 0,
  staff: 0,
  measure,
  voice: 0,
  event,
})

const E4: Note = { step: 'E', alter: 0, octave: 4 }
const C4: Note = { step: 'C', alter: 0, octave: 4 }
const D4: Note = { step: 'D', alter: 0, octave: 4 }
const G4: Note = { step: 'G', alter: 0, octave: 4 }
const REST: Note[] = []

function events(base: DurationBase, ...chords: Note[][]): Event[] {
  return chords.map((notes) => ({ duration: { base, dots: 0 }, notes }))
}

// A guitar part of two measures in 4/4 that starts with these events.
function guitar(...written: Event[]): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  return writeEvents(empty, START, written).score
}

// The notes of the first measure, each as its string and fret and how it
// leads on: '3/5 hammerOn'.
function frets(score: Score, measure = 0): string[] {
  return voiceAt(score, at(0, measure)).events.map(({ notes }) =>
    notes
      .map(({ string, fret, legato }) =>
        [`${string ?? '?'}/${fret ?? '?'}`, legato ?? ''].join(' ').trim(),
      )
      .join('+'),
  )
}

const HAMMERED = setLegato(
  setLegato(
    guitar(...events('quarter', [C4], [D4], [C4], [G4])),
    at(0),
    0,
    'hammerOn',
  ),
  at(1),
  0,
  'pullOff',
)

test('a hammer-on and a pull-off put their notes on one string, and a note that is on another string is not reached', () => {
  assert.deepEqual(frets(HAMMERED), [
    '2/1 hammerOn',
    '2/3 pullOff',
    '2/1',
    '?/?',
  ])
  // C, open E: the string that has both is the second.
  const toOpen = guitar(...events('quarter', [C4], [E4]))
  assert.deepEqual(frets(setLegato(toOpen, at(0), 0, 'hammerOn')).slice(0, 2), [
    '2/1 hammerOn',
    '2/5',
  ])
  const onFirst = guitar(
    ...events('quarter', [C4], [{ ...E4, string: 1, fret: 0 }]),
  )
  const place = { ...C4, string: 2, fret: 1 }
  const apart = setNotes(onFirst, at(0), [place])
  assert.equal(legatoTarget(apart, at(0), 0, 'hammerOn'), undefined)
  assert.throws(() => setLegato(apart, at(0), 0, 'hammerOn'), RangeError)
})

test('a finger is hammered on upwards and pulled off downwards, slides between two pressed frets, and goes to no rest', () => {
  const score = guitar(...events('quarter', [D4], [C4], REST, [E4]))
  const can = (event: number, legato: Legato) =>
    legatoTarget(score, at(event), 0, legato) !== undefined
  assert.deepEqual(
    [can(0, 'hammerOn'), can(0, 'pullOff'), can(0, 'slide')],
    [false, true, true],
  )
  assert.equal(can(1, 'hammerOn'), false)
  // An open E pulled off to is the lowest a string has.
  const low = guitar(
    ...events(
      'quarter',
      [{ step: 'F', alter: 0, octave: 2 }],
      [{ step: 'E', alter: 0, octave: 2 }],
    ),
  )
  assert.equal(legatoTarget(low, at(0), 0, 'pullOff')?.string, 6)
  assert.equal(legatoTarget(low, at(0), 0, 'slide'), undefined)
})

test('notes that lead from one to the next stay on their string as they are transposed, and go to one that has them all where it has not', () => {
  const up = transposeEvents(HAMMERED, [at(0), at(1), at(2)], {
    steps: 1,
    semitones: 2,
  })
  assert.deepEqual(frets(up).slice(0, 3), [
    '2/3 hammerOn',
    '2/5 pullOff',
    '2/3',
  ])
  const down = transposeScoreBy(HAMMERED, -5)
  assert.deepEqual(frets(down).slice(0, 3), [
    '3/0 hammerOn',
    '3/2 pullOff',
    '3/0',
  ])
  assert.deepEqual(settleLegatos(down).lost, [])
})

test('one of two joined notes moved past the other leads there no more, and which went is told', () => {
  const past = settleLegatos(alterNotes(HAMMERED, [at(1)], -3))
  assert.deepEqual(frets(past.score).slice(0, 3), ['2/1', '2/0', '2/1'])
  assert.deepEqual(past.lost, [
    { ref: at(0), legato: 'hammerOn' },
    { ref: at(1), legato: 'pullOff' },
  ])
  const gone = settleLegatos(deleteEvents(HAMMERED, [at(1)]))
  assert.equal(eventAt(gone.score, at(0)).notes[0]?.legato, undefined)
  assert.deepEqual(gone.lost, [{ ref: at(0), legato: 'hammerOn' }])
  const moved = setNotes(HAMMERED, at(1), [{ ...D4, string: 3, fret: 7 }])
  assert.equal(settleLegatos(moved).lost.length, 1)
  assert.equal(settleLegatos(HAMMERED).score, HAMMERED)
})

test('a joined note moved over another of its chord leaves that one where it was on the neck', () => {
  const chord = guitar(
    ...events('quarter', [{ ...C4, string: 2, fret: 1 }, E4], [D4]),
  )
  const joined = setLegato(chord, at(0), 0, 'hammerOn')
  const over = repitchNote(joined, at(0), 0, G4)
  assert.deepEqual(eventAt(over, at(0)).notes[0], E4)
})

test('a note cut by the barline leads on from its last piece', () => {
  const place = { string: 2, fret: 1 }
  const { score } = writeEvents(guitar(), { ...START, tick: 20160 }, [
    ...events('half', [{ ...C4, ...place, legato: 'slide' }]),
    ...events('quarter', [{ ...D4, string: 2, fret: 3 }]),
  ])
  assert.equal(frets(score).at(-1), '2/1')
  assert.deepEqual(frets(score, 1).slice(0, 2), ['2/1 slide', '2/3'])
})

test('hammer-ons, pull-offs, and slides are kept in a file, on a guitar part alone', () => {
  assert.deepEqual(scoreFromFile(scoreToFile(HAMMERED), 'test'), HAMMERED)
  const other = scoreToFile(HAMMERED).replace('"hammerOn"', '"tapped"')
  assert.throws(() => scoreFromFile(other, 'test'), ScoreFileError)
  const onPiano = setInstrument(HAMMERED, 0, 'piano')
  assert.ok(onPiano)
  assert.equal(eventAt(onPiano, at(0)).notes[0]?.legato, undefined)
})

// Each performed note as its pitch, start, and length, with the moves of its
// pitch as the pitch and when each starts and ends.
function sounded(score: Score) {
  const round = (seconds: number) => Math.round(seconds * 1000) / 1000
  return performScore(score).notes.map(({ midi, start, length, moves }) => [
    midi,
    round(start),
    round(length),
    (moves ?? []).map((move) => [move.midi, round(move.from), round(move.to)]),
  ])
}

test('a hammered and a pulled note are not struck again: one note goes on through all three pitches', () => {
  assert.deepEqual(sounded(HAMMERED), [
    [
      60,
      0,
      1.5,
      [
        [62, 0.5, 0.5],
        [60, 1, 1],
      ],
    ],
    [67, 1.5, 0.5, []],
  ])
  assert.deepEqual(
    performScore(HAMMERED)
      .notes.flatMap(soundedNotes)
      .map(({ midi, start, end, source }) => [midi, start, end, source.event]),
    [
      [60, 0, 0.5, 0],
      [62, 0.5, 1, 1],
      [60, 1, 1.5, 2],
      [67, 1.5, 2, 3],
    ],
  )
})

test('a slide holds its note for two thirds of its length and goes on without a new stroke, tied pieces and all', () => {
  const tied = guitar(
    ...events('quarter', [{ ...C4, tieToNext: true }], [C4], [D4], [G4]),
  )
  const score = setLegato(tied, at(1), 0, 'slide')
  assert.deepEqual(sounded(score).slice(0, 1), [[60, 0, 1.5, [[62, 0.667, 1]]]])
})

test('a note with a tremolo, and one with grace notes before it, are struck though a finger leads to them', () => {
  const shaken = setTremolo(HAMMERED, [at(1)], 1)
  assert.deepEqual(
    performScore(shaken).notes.map(({ midi }) => midi),
    [60, 62, 62, 60, 67],
  )
  const graced = setGraceNotes(HAMMERED, at(1), {
    pitches: [E4],
    slashed: true,
  })
  assert.deepEqual(
    performScore(graced).notes.map(({ midi }) => midi),
    [60, 64, 62, 67],
  )
})

test('a MIDI file has a note of its own for each note a finger goes on to', () => {
  const bytes = exportMidi(HAMMERED)
  const { score } = importMidi(bytes, 'test')
  assert.deepEqual(
    voiceAt(score, at(0)).events.map(({ notes }) => notes[0]?.step),
    ['C', 'D', 'C', 'G'],
  )
})

test('a group of joined notes has one slur, and none where a written slur is over all of it', () => {
  const slursOf = (score: Score) =>
    legatoSlurs(voiceAt(score, at(0)).events).map(({ from, to }) => [from, to])
  assert.deepEqual(slursOf(HAMMERED), [[0, 2]])
  assert.deepEqual(slursOf(toggleSlur(HAMMERED, at(0), at(3))), [])
  assert.deepEqual(slursOf(toggleSlur(HAMMERED, at(0), at(1))), [[0, 2]])
})

function shown(score: Score): Score {
  return {
    ...score,
    parts: score.parts.map((part) => ({ ...part, showTab: true })),
  }
}

test('hammer-ons, pull-offs, and slides survive export and import, over a barline too, with the slurs that are theirs told from the music’s own', () => {
  const plain = guitar(
    ...events('quarter', [C4], [D4], [C4], [D4], [E4], [D4], [G4], [G4]),
  )
  const joined = [
    [at(0), 'hammerOn'],
    [at(1), 'pullOff'],
    [at(3), 'slide'],
    [at(0, 1), 'pullOff'],
  ] as const
  const score = toggleSlur(
    joined.reduce(
      (marked, [ref, legato]) => setLegato(marked, ref, 0, legato),
      plain,
    ),
    at(3),
    at(2, 1),
  )
  for (const written of [score, shown(score)]) {
    const xml = exportMusicXml(written)
    const again = importMusicXml(xml, 'test')
    assert.deepEqual(again.report.items, [])
    assert.deepEqual(again.score.parts[0]?.staves, written.parts[0]?.staves)
  }
  const xml = exportMusicXml(score)
  assert.match(
    xml,
    /<string>2<\/string>\s*<fret>1<\/fret>\s*<hammer-on number="2" type="start">H<\/hammer-on>/,
  )
  assert.equal(xml.match(/<slur [^>]*type="start"/g)?.length, 2)
})

// D on the second string, slid into from below, and slid off downwards.
const SLID = setSlideOut(
  setSlideIn(guitar(...events('half', [D4], [G4])), at(0), 0, 'up'),
  at(0),
  0,
  'down',
)

test('a slide into a note starts it three half steps off and arrives at once, and one off it leaves its pitch as it ends', () => {
  assert.deepEqual(sounded(SLID), [
    [
      62,
      0,
      1,
      [
        [59, 0, 0],
        [62, 0, 0.15],
        [59, 0.85, 1],
      ],
    ],
    [67, 1, 1, []],
  ])
  // A short note is slid through no more than a third of it.
  const short = setSlideIn(guitar(...events('16th', [D4])), at(0), 0, 'down')
  assert.deepEqual(sounded(short), [
    [
      62,
      0,
      0.125,
      [
        [65, 0, 0],
        [62, 0, 0.042],
      ],
    ],
  ])
})

test('a slide off a note takes the place of how it led to the next, and is kept as its note is transposed or cut by a barline', () => {
  const off = setSlideOut(HAMMERED, at(0), 0, 'up')
  assert.equal(eventAt(off, at(0)).notes[0]?.legato, undefined)
  assert.equal(eventAt(off, at(0)).notes[0]?.slideOut, 'up')
  const on = setLegato(off, at(0), 0, 'slide')
  assert.equal(eventAt(on, at(0)).notes[0]?.slideOut, undefined)
  const up = alterNotes(SLID, [at(0)], 1)
  assert.deepEqual(eventAt(up, at(0)).notes, [
    { step: 'D', alter: 1, octave: 4, slideIn: 'up', slideOut: 'down' },
  ])
  const { score } = writeEvents(guitar(), { ...START, tick: 20160 }, [
    ...events('half', eventAt(SLID, at(0)).notes),
  ])
  const ends = [0, 1].map((measure) => {
    const [note] =
      voiceAt(score, at(0, measure)).events.find(({ notes }) => notes.length)
        ?.notes ?? []
    return [note?.slideIn, note?.slideOut]
  })
  assert.deepEqual(ends, [
    ['up', undefined],
    [undefined, 'down'],
  ])
})

test('slides into notes and off them survive a file, and export and import, on each note of a chord', () => {
  const chord = guitar(
    ...events('half', [
      { ...G4, octave: 3, string: 4, fret: 5, slideIn: 'down' },
      { ...C4, string: 3, fret: 5, slideOut: 'up' },
    ]),
  )
  for (const score of [SLID, chord]) {
    assert.deepEqual(scoreFromFile(scoreToFile(score), 'test'), score)
    const again = importMusicXml(exportMusicXml(shown(score)), 'test')
    assert.deepEqual(again.report.items, [])
    assert.deepEqual(again.score.parts[0]?.staves, score.parts[0]?.staves)
  }
  const both = scoreToFile(HAMMERED).replace(
    '"legato":"hammerOn"',
    '"legato":"hammerOn","slideOut":"up"',
  )
  assert.throws(() => scoreFromFile(both, 'test'), ScoreFileError)
})

const D_THEN_G = guitar(...events('half', [D4], [G4]))

// The moves of the pitch of the first note, bent so.
function bentMoves(bend: Bend, score = D_THEN_G) {
  return sounded(setBend(score, at(0), 0, bend))[0]?.[3]
}

test('a bend goes up through the first quarter of its note, one before the note is there as it is plucked, and a release goes back from the half to three quarters', () => {
  assert.deepEqual(bentMoves({ by: 2 }), [[64, 0, 0.25]])
  assert.deepEqual(bentMoves({ by: 0.5, released: true }), [
    [62.5, 0, 0.25],
    [62, 0.5, 0.75],
  ])
  assert.deepEqual(bentMoves({ by: 1, before: true, released: true }), [
    [63, 0, 0],
    [62, 0.5, 0.75],
  ])
})

test('a note slid into is bent once it is there, and one that is hammered on is bent from where it is reached', () => {
  const slid = setSlideIn(D_THEN_G, at(0), 0, 'up')
  assert.deepEqual(bentMoves({ by: 2 }, slid), [
    [59, 0, 0],
    [62, 0, 0.15],
    [64, 0.15, 0.25],
  ])
  const hammered = setBend(HAMMERED, at(1), 0, { by: 1 })
  assert.deepEqual(sounded(hammered)[0]?.[3], [
    [62, 0.5, 0.5],
    [63, 0.5, 0.625],
    [60, 1, 1],
  ])
})

test('a bend is on the first piece of a note cut by a barline, and kept as the note is transposed, but on another instrument’s part', () => {
  const bend: Bend = { by: 2, released: true }
  const { score } = writeEvents(guitar(), { ...START, tick: 20160 }, [
    ...events('half', [{ ...D4, bend }]),
  ])
  const bends = [0, 1].map(
    (measure) =>
      voiceAt(score, at(0, measure)).events.find(({ notes }) => notes.length)
        ?.notes[0]?.bend,
  )
  assert.deepEqual(bends, [bend, undefined])
  const bent = setBend(D_THEN_G, at(0), 0, bend)
  const higher = transposeScoreBy(bent, 2)
  assert.deepEqual(eventAt(higher, at(0)).notes[0]?.bend, bend)
  const onPiano = setInstrument(bent, 0, 'piano')
  assert.ok(onPiano)
  assert.equal(eventAt(onPiano, at(0)).notes[0]?.bend, undefined)
})

test('every bend survives a file, and export and import, and a file’s bend by an amount there is none of is refused', () => {
  const bends: Bend[] = [
    { by: 0.5 },
    { by: 1, released: true },
    { by: 2, before: true },
    { by: 3, before: true, released: true },
  ]
  const score = bends.reduce(
    (bent, bend, index) => setBend(bent, at(index), 0, bend),
    guitar(...events('quarter', [D4], [D4], [D4], [D4])),
  )
  assert.deepEqual(scoreFromFile(scoreToFile(score), 'test'), score)
  const again = importMusicXml(exportMusicXml(shown(score)), 'test')
  assert.deepEqual(again.report.items, [])
  assert.deepEqual(again.score.parts[0]?.staves, score.parts[0]?.staves)
  const other = scoreToFile(score).replace('"by":0.5', '"by":0.7')
  assert.throws(() => scoreFromFile(other, 'test'), ScoreFileError)
})

test('a note written in place of the one a finger goes on to stays on that string, whatever another voice strikes with it', () => {
  const typed = writeEvents(
    setLegato(guitar(...events('quarter', [C4], [D4])), at(0), 0, 'hammerOn'),
    { ...START, tick: TICKS_PER_QUARTER },
    events('quarter', [D4]),
  ).score
  const { score, lost } = settleLegatos(typed)
  assert.deepEqual(lost, [])
  assert.deepEqual(eventAt(score, at(1)).notes, [{ ...D4, string: 2, fret: 3 }])
})
