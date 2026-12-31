import assert from 'node:assert/strict'
import { test } from 'node:test'
import { produce } from 'immer'
import {
  comparedCount,
  isCompared,
  setCompared,
  eventAt,
  guitarStudy,
  importGuitarText,
  importMidi,
  importMusicXml,
  textThatFits,
  newScore,
  odeToJoy,
  scoreFromFile,
  ScoreFileError,
  scoreToFile,
  staffMeasureAt,
  setClef,
  setLineBreaks,
  setGraceNotes,
  setOrnament,
  setTremoloToNext,
  setTremolo,
  setGlissando,
  setArpeggio,
  toggleArticulation,
  setDynamic,
  setBreak,
  setLyric,
  setMeasureMeta,
  setScoreText,
  setWords,
  setSound,
  toggleLineStart,
  toggleOctaveLine,
  toggleSlur,
  markUnsure,
  passAsRight,
  unsureOfTakes,
  writeEvents,
  writeTake,
  type Event,
  type Instrument,
  type Pitch,
  type Score,
} from '../src/index.ts'

test('a score saved to a file opens the same, under the id it is given', () => {
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const marked = setMeasureMeta(
    toggleSlur(setLyric(odeToJoy(), first, 1, 'Joy-'), first, {
      ...first,
      event: 2,
    }),
    7,
    { repeatEnd: true, ending: [1] },
  )
  const opened = scoreFromFile(scoreToFile(marked), 'a-new-id')
  assert.deepEqual(opened, { ...marked, id: 'a-new-id' })
})

test('a soprano recorder score keeps its octave clef and its recorder', () => {
  const tune = newScore({
    id: 'tune',
    title: 'Tune',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const opened = scoreFromFile(scoreToFile(tune), tune.id)
  assert.equal(opened.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8va')
  assert.deepEqual(opened, tune)
})

test('a score of sixteen parts, as an import can make, is saved and opened', () => {
  const study = guitarStudy()
  const [part] = study.parts
  assert.ok(part)
  const band = { ...study, parts: Array.from({ length: 16 }, () => part) }
  assert.deepEqual(scoreFromFile(scoreToFile(band), band.id), band)
})

test('a guitar score keeps its tuning, its tablature, and every fret', () => {
  const study = guitarStudy()
  const opened = scoreFromFile(scoreToFile(study), study.id)
  assert.deepEqual(opened, study)
})

test('a score keeps the measures a take was unsure of', () => {
  const take = {
    notes: [{ midi: 60, start: 0, end: 1, isUnsure: true }],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  const score = writeTake(odeToJoy(), take, first)
  const opened = scoreFromFile(scoreToFile(score), score.id)
  assert.deepEqual(unsureOfTakes(opened), [{ part: 0, staff: 0, measure: 0 }])
})

test('a score keeps what left a measure unsure and what was passed as right in it', () => {
  const first = { part: 0, staff: 0, measure: 0 }
  const marked = markUnsure(odeToJoy(), [first], 'page')
  const score = passAsRight(marked, [{ at: first, finding: 'short 3 of 4' }])
  const opened = scoreFromFile(scoreToFile(score), score.id)
  const kept = opened.parts[0]?.staves[0]?.measures[0]
  assert.equal(kept?.unsureFrom, 'page')
  assert.deepEqual(kept?.passed, ['short 3 of 4'])
})

test('a score keeps which of its measures were compared with its page', () => {
  const score = setCompared(odeToJoy(), [1, 3], true)
  const opened = scoreFromFile(scoreToFile(score), score.id)
  assert.equal(isCompared(opened, 0), false)
  assert.equal(isCompared(opened, 1), true)
  assert.equal(comparedCount(opened), 2)
})

test('a score keeps which rows are shown under its staff', () => {
  const score = odeToJoy()
  const shown = {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      showTab: true,
      showFingerings: true,
      showNoteNames: false,
    })),
  }
  assert.deepEqual(scoreFromFile(scoreToFile(shown), score.id), shown)
})

test('a score keeps the sound chosen for a part, and one with none opens with none', () => {
  const score = odeToJoy()
  const [part] = score.parts
  assert.ok(part)
  const chosen: Score = { ...score, parts: [{ ...part, sound: 'grand-piano' }] }
  assert.deepEqual(scoreFromFile(scoreToFile(chosen), score.id), chosen)
  const opened = scoreFromFile(scoreToFile(score), score.id)
  assert.equal('sound' in (opened.parts[0] ?? {}), false)
})

// Ode to Joy, its part played in a sound of a soundfont.
function imported(changes: object = {}) {
  const score = odeToJoy()
  const importedSound = {
    font: '4b2-9zk1f',
    fontName: 'Test tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
    ...changes,
  }
  return { ...score, parts: [{ ...score.parts[0], importedSound }] }
}

test('a score keeps the name of an imported sound on one line, and nothing else that a file says of it', () => {
  const text = JSON.stringify({
    format: 'gakufu',
    score: imported({ name: 'Pluck\n\u202eed', samples: 'AAAA' }),
  })
  assert.deepEqual(
    scoreFromFile(text, 'ode-to-joy').parts,
    imported({ name: 'Pluck ed' }).parts,
  )
})

test('a file that is not a Gakufu file is refused in plain words', () => {
  for (const text of ['<score-partwise/>', '{"score": {}}', '[1, 2]', '']) {
    assert.throws(() => scoreFromFile(text, 'id'), {
      name: 'Error',
      message: 'This is not a Gakufu file.',
    })
  }
  assert.throws(() => scoreFromFile('nonsense', 'id'), ScoreFileError)
})

test('a file from a newer Gakufu is refused, not half-read', () => {
  const newer = JSON.stringify({
    format: 'gakufu',
    score: { ...odeToJoy(), schemaVersion: 9 },
  })
  assert.throws(() => scoreFromFile(newer, 'id'), {
    message: 'This file was saved by a newer Gakufu than this one can open.',
  })
})

test('a file whose score would break the editor is refused as damaged', () => {
  const score = odeToJoy()
  const damaged = [
    { ...score, measures: score.measures.slice(1) },
    { ...score, parts: [] },
    {
      ...score,
      measures: score.measures.map((meta) => ({
        ...meta,
        time: { beats: 4, beatType: 3 },
      })),
    },
    {
      ...score,
      parts: [{ ...score.parts[0], instrument: 'kazoo' }],
    },
    { ...score, parts: [{ ...score.parts[0], showFingerings: 'yes' }] },
    { ...score, parts: [{ ...score.parts[0], showNoteNames: 1 }] },
    // Two staves are a hand's each, and a hand is not both.
    { ...score, parts: [{ ...score.parts[0], hand: 'left' }] },
    { ...score, parts: [{ ...score.parts[0], sound: 'kazoo' }] },
    { ...score, parts: [{ ...score.parts[0], sound: 3 }] },
    { ...score, parts: [{ ...score.parts[0], importedSound: 'Pluck' }] },
    imported({ font: '../another' }),
    imported({ bank: -1 }),
    imported({ program: 1.5 }),
    imported({ name: 'P'.repeat(257) }),
  ]
  for (const broken of damaged) {
    const text = JSON.stringify({ format: 'gakufu', score: broken })
    assert.throws(() => scoreFromFile(text, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a file with numbers no real score has is refused before it can hang the editor', () => {
  const score = odeToJoy()
  const withFirstNote = (change: object) => ({
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map((measure) => ({
          ...measure,
          voices: measure.voices.map((voice) => ({
            events: voice.events.map((event) => ({
              ...event,
              notes: event.notes.map((note) => ({ ...note, ...change })),
            })),
          })),
        })),
      })),
    })),
  })
  const absurd = [
    withFirstNote({ octave: 1_000_000_000 }),
    withFirstNote({ fret: 1_000_000_000 }),
    { ...score, measures: score.measures.map((m) => ({ ...m, tempo: 1e308 })) },
    { ...score, measures: score.measures.map((m) => ({ ...m, ending: [0] })) },
    {
      ...score,
      measures: score.measures.map((m) => ({ ...m, tempoBeat: { base: 'q' } })),
    },
    {
      ...score,
      parts: score.parts.map((part) => ({
        ...part,
        staves: part.staves.map((staff) => ({
          measures: staff.measures.map((m) => ({ ...m, voices: [] })),
        })),
      })),
    },
  ]
  for (const broken of absurd) {
    const text = JSON.stringify({ format: 'gakufu', score: broken })
    assert.throws(() => scoreFromFile(text, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a score in 3/64 time, which MusicXML import allows, is saved and opened', () => {
  const score = odeToJoy()
  const odd = {
    ...score,
    measures: score.measures.map((meta) => ({
      ...meta,
      time: { beats: 3, beatType: 64 },
    })),
  }
  assert.deepEqual(scoreFromFile(scoreToFile(odd), odd.id), odd)
})

test('a file with no version is damaged, not from a newer Gakufu', () => {
  const { schemaVersion: _, ...unversioned } = odeToJoy()
  const text = JSON.stringify({ format: 'gakufu', score: unversioned })
  assert.throws(() => scoreFromFile(text, 'id'), {
    message: 'This Gakufu file is damaged.',
  })
})

// A small piano score as a file of a version: the Gakufu before fingers and
// fermatas saved it so in version 1.
function savedIn(version: number): string {
  return (
    `{"format":"gakufu","score":{"id":"old","schemaVersion":${version},` +
    '"title":"Saved before","parts":[{"instrument":"piano","staves":[' +
    '{"measures":[{"clef":"treble","voices":[{"events":[{"duration":' +
    '{"base":"half","dots":0},"notes":[{"step":"C","alter":0,"octave":4},' +
    '{"step":"E","alter":0,"octave":4}],"lyrics":[{"verse":1,"text":"la"}],' +
    '"articulations":["staccato"]}]}]}]},{"measures":[{"clef":"bass",' +
    '"voices":[{"events":[{"duration":{"base":"half","dots":0},"notes":[]}]}]' +
    '}]}]}],"measures":[{"time":{"beats":2,"beatType":4},' +
    '"key":{"fifths":0,"mode":"major"}}]}}'
  )
}

test('a file saved in an earlier version opens, and saves the same in this one', () => {
  assert.equal(scoreToFile(scoreFromFile(savedIn(1), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(2), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(3), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(4), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(5), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(6), 'old')), savedIn(8))
  assert.equal(scoreToFile(scoreFromFile(savedIn(7), 'old')), savedIn(8))
})

// Three quarter notes as a file of a version, the first with a word and all
// under one slur.
function slurredIn(version: number): string {
  const note = (marks: string) =>
    `{"duration":{"base":"quarter","dots":0},"notes":[{"step":"C","alter":0,` +
    `"octave":5}]${marks}}`
  const events = [
    note(',"lyrics":[{"verse":1,"text":"oh"}],"slurStart":true'),
    note(''),
    note(',"slurEnd":true'),
  ]
  return (
    `{"format":"gakufu","score":{"id":"old","schemaVersion":${version},` +
    '"title":"Slurred","parts":[{"instrument":"recorder","staves":[' +
    `{"measures":[{"clef":"treble","voices":[{"events":[${events.join()}]}]}]}` +
    ']}],"measures":[{"time":{"beats":3,"beatType":4},' +
    '"key":{"fifths":0,"mode":"major"}}]}}'
  )
}

function firstLyrics(score: Score) {
  return score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.lyrics
}

test('a syllable of a file saved before version 3 is held along its slur, as it was drawn then, and one saved since only as it says', () => {
  assert.deepEqual(firstLyrics(scoreFromFile(slurredIn(2), 'old')), [
    { verse: 1, text: 'oh', heldOver: 2 },
  ])
  assert.deepEqual(firstLyrics(scoreFromFile(slurredIn(3), 'new')), [
    { verse: 1, text: 'oh' },
  ])
})

test('a long file saved before version 3 is opened at once, all under one slur', () => {
  const events = Array.from({ length: 200 }, () => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 5 }],
    lyrics: [{ verse: 1, text: 'la' }],
  }))
  const [first, ...others] = events
  const measures = Array.from({ length: 400 }, (_, index) => ({
    clef: 'treble',
    voices: [
      {
        events:
          index === 0 ? [{ ...first, slurStart: true }, ...others] : events,
      },
    ],
  }))
  const score = {
    id: 'old',
    schemaVersion: 2,
    title: 'Slurred',
    measures: measures.map(() => ({
      time: { beats: 4, beatType: 4 },
      key: { fifths: 0, mode: 'major' },
    })),
    parts: [{ instrument: 'recorder', staves: [{ measures }] }],
  }
  const from = performance.now()
  const opened = scoreFromFile(JSON.stringify({ format: 'gakufu', score }), 'a')
  assert.deepEqual(firstLyrics(opened), [{ verse: 1, text: 'la' }])
  // Each syllable was looked for from the first one, for half a minute in all.
  assert.ok(performance.now() - from < 8000)
})

test('how long a syllable is held is kept in a file, and a hold over no whole number of notes is damaged', () => {
  const held = (heldOver: unknown) =>
    slurredIn(3).replace('"text":"oh"', `"text":"oh","heldOver":${heldOver}`)
  assert.deepEqual(firstLyrics(scoreFromFile(held(2), 'id')), [
    { verse: 1, text: 'oh', heldOver: 2 },
  ])
  for (const heldOver of [0, -1, 1.5, '"2"', true]) {
    assert.throws(() => scoreFromFile(held(heldOver), 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('the small notes before a note are kept in a file, and a rest has none', () => {
  const pitch: Pitch = { step: 'D', alter: 1, octave: 5 }
  const grace = { pitches: [pitch], slashed: true, slurred: true }
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const graced = setGraceNotes(odeToJoy(), first, grace)
  const opened = scoreFromFile(scoreToFile(graced), graced.id)
  assert.deepEqual(eventAt(opened, first).grace, grace)
  assert.deepEqual(opened, graced)
  const beforeRest = scoreToFile(graced).replace(
    '"notes":[{"step":"E","alter":0,"octave":4}]',
    '"notes":[]',
  )
  assert.notEqual(beforeRest, scoreToFile(graced))
  assert.throws(() => scoreFromFile(beforeRest, 'id'), ScoreFileError)
  const tooMany = setGraceNotes(odeToJoy(), first, {
    pitches: Array.from({ length: 9 }, () => pitch),
  })
  assert.throws(() => scoreFromFile(scoreToFile(tooMany), 'id'), ScoreFileError)
})

const FIRST_EVENT = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

test('an ornament is kept in a file, and a rest or a wavy line with no trill has none', () => {
  const first = FIRST_EVENT
  const ornament = { kind: 'trill', alter: -1, line: true } as const
  const trilled = setOrnament(odeToJoy(), [first], ornament)
  const opened = scoreFromFile(scoreToFile(trilled), trilled.id)
  assert.deepEqual(eventAt(opened, first).ornament, ornament)
  assert.deepEqual(opened, trilled)
  const overRest = scoreToFile(trilled).replace(
    '"notes":[{"step":"E","alter":0,"octave":4}]',
    '"notes":[]',
  )
  assert.notEqual(overRest, scoreToFile(trilled))
  assert.throws(() => scoreFromFile(overRest, 'id'), ScoreFileError)
  const turnWithLine = scoreToFile(trilled).replace('"trill"', '"turn"')
  assert.throws(() => scoreFromFile(turnWithLine, 'id'), ScoreFileError)
})

test('an arpeggio, a tremolo, a tremolo between two notes, and a glissando are kept in a file, and a rest has none', () => {
  const at = (event: number) => ({ ...FIRST_EVENT, event })
  const marked = setGlissando(
    setTremoloToNext(
      setTremolo(setArpeggio(odeToJoy(), [at(0)], 'down'), [at(1)], 3),
      at(2),
      2,
    ),
    at(3),
    'wavy',
  )
  const opened = scoreFromFile(scoreToFile(marked), marked.id)
  assert.deepEqual(opened, marked)
  assert.deepEqual(
    [0, 1, 2, 3].map((event) => {
      const { arpeggio, tremolo, tremoloToNext, glissando } = eventAt(
        opened,
        at(event),
      )
      return { arpeggio, tremolo, tremoloToNext, glissando }
    }),
    [
      {
        arpeggio: 'down',
        tremolo: undefined,
        tremoloToNext: undefined,
        glissando: undefined,
      },
      {
        arpeggio: undefined,
        tremolo: 3,
        tremoloToNext: undefined,
        glissando: undefined,
      },
      {
        arpeggio: undefined,
        tremolo: undefined,
        tremoloToNext: 2,
        glissando: undefined,
      },
      {
        arpeggio: undefined,
        tremolo: undefined,
        tremoloToNext: undefined,
        glissando: 'wavy',
      },
    ],
  )
  const onRest = scoreToFile(marked).replace(
    '"notes":[{"step":"E","alter":0,"octave":4}],"arpeggio"',
    '"notes":[],"arpeggio"',
  )
  assert.notEqual(onRest, scoreToFile(marked))
  assert.throws(() => scoreFromFile(onRest, 'id'), ScoreFileError)
  const fourStrokes = scoreToFile(marked).replace('"tremolo":3', '"tremolo":4')
  assert.notEqual(fourStrokes, scoreToFile(marked))
  assert.throws(() => scoreFromFile(fourStrokes, 'id'), ScoreFileError)
})

test('a breath mark, a caesura, a staccatissimo, and an sfz are kept in a file, and a rest has no breath mark after it', () => {
  const at = (event: number) => ({ ...FIRST_EVENT, event })
  const marked = setDynamic(
    toggleArticulation(
      setBreak(setBreak(odeToJoy(), [at(0)], 'breath'), [at(1)], 'caesura'),
      [at(2)],
      'staccatissimo',
    ),
    at(3),
    'sfz',
  )
  const opened = scoreFromFile(scoreToFile(marked), marked.id)
  assert.deepEqual(opened, marked)
  assert.deepEqual(
    [0, 1, 2, 3].map((event) => {
      const { breakAfter, articulations, dynamic } = eventAt(opened, at(event))
      return [breakAfter, articulations, dynamic]
    }),
    [
      ['breath', undefined, undefined],
      ['caesura', undefined, undefined],
      [undefined, ['staccatissimo'], undefined],
      [undefined, undefined, 'sfz'],
    ],
  )
  const afterRest = scoreToFile(marked).replace(
    '"notes":[{"step":"E","alter":0,"octave":4}],"breakAfter":"breath"',
    '"notes":[],"breakAfter":"breath"',
  )
  assert.notEqual(afterRest, scoreToFile(marked))
  assert.throws(() => scoreFromFile(afterRest, 'id'), ScoreFileError)
})

test('where the lines of a score break is kept in a file, and a break or a number of measures there is no such thing as is refused as damaged', () => {
  const printed = toggleLineStart(odeToJoy(), 4)
  assert.deepEqual(scoreFromFile(scoreToFile(printed), printed.id), printed)
  const fours = setLineBreaks(printed, 4)
  assert.deepEqual(scoreFromFile(scoreToFile(fours), fours.id), fours)
  const damaged = [
    scoreToFile(printed).replace('"starts":"line"', '"starts":"here"'),
    scoreToFile(fours).replace('"lines":4', '"lines":0'),
    scoreToFile(fours).replace('"lines":4', '"lines":2.5'),
    scoreToFile(fours).replace('"lines":4', '"lines":"printed"'),
  ]
  for (const file of damaged) {
    assert.throws(() => scoreFromFile(file, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('words at a note and a rehearsal mark are kept in a file, and words are under the staff only where there are words', () => {
  const at = (event: number) => ({ ...FIRST_EVENT, event })
  const marked = setMeasureMeta(
    setWords(setWords(odeToJoy(), at(0), 'dolce', 'below'), at(1), 'pizz.'),
    1,
    { rehearsal: 'A' },
  )
  const opened = scoreFromFile(scoreToFile(marked), marked.id)
  assert.deepEqual(opened, marked)
  assert.deepEqual(
    [0, 1].map((event) => {
      const { words, wordsBelow } = eventAt(opened, at(event))
      return [words, wordsBelow]
    }),
    [
      ['dolce', true],
      ['pizz.', undefined],
    ],
  )
  assert.equal(opened.measures[1]?.rehearsal, 'A')
  const underNothing = scoreToFile(marked).replace('"words":"dolce",', '')
  assert.notEqual(underNothing, scoreToFile(marked))
  assert.throws(() => scoreFromFile(underNothing, 'id'), ScoreFileError)
})

test('a clef that changes inside a measure is kept in a file', () => {
  const changed = setClef(
    odeToJoy(),
    { part: 0, staff: 0, measure: 2 },
    'bass',
    13440,
  )
  const opened = scoreFromFile(scoreToFile(changed), changed.id)
  assert.deepEqual(opened.parts[0]?.staves[0]?.measures[2]?.clefChanges, [
    { at: 13440, clef: 'bass' },
  ])
  assert.deepEqual(opened, changed)
})

test('a file whose clef changes are out of order or change nothing is damaged', () => {
  const withChanges = (clefChanges: unknown) =>
    JSON.stringify({
      format: 'gakufu',
      score: produce(odeToJoy(), (draft) => {
        Object.assign(draft.parts[0]?.staves[0]?.measures[0] ?? {}, {
          clefChanges,
        })
      }),
    })
  const refused = [
    [],
    [{ at: 0, clef: 'bass' }],
    [{ at: 6720, clef: 'treble' }],
    [{ at: 6720, clef: 'alto' }],
    [
      { at: 13440, clef: 'bass' },
      { at: 6720, clef: 'treble' },
    ],
  ]
  for (const clefChanges of refused) {
    assert.throws(() => scoreFromFile(withChanges(clefChanges), 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a file whose beams end before they start, or start outside a measure, is damaged', () => {
  const withBeams = (beams: unknown) =>
    JSON.stringify({
      format: 'gakufu',
      score: produce(odeToJoy(), (draft) => {
        const [voice] = draft.parts[0]?.staves[0]?.measures[0]?.voices ?? []
        Object.assign(voice ?? {}, { beams })
      }),
    })
  const opened = scoreFromFile(withBeams([{ from: 0, to: 6720 }]), 'id')
  assert.deepEqual(opened.parts[0]?.staves[0]?.measures[0]?.voices[0]?.beams, [
    { from: 0, to: 6720 },
  ])
  const refused = [
    'all',
    [{ from: 6720, to: 6720 }],
    [{ from: -1, to: 6720 }],
    [{ from: 0, to: 1e9 }],
    [{ from: 0 }],
  ]
  for (const beams of refused) {
    assert.throws(() => scoreFromFile(withBeams(beams), 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a file saved before octave lines opens with none on either staff', () => {
  assert.deepEqual(
    scoreFromFile(savedIn(1), 'old').parts[0]?.staves.map(
      (staff) => 'octaveLines' in staff,
    ),
    [false, false],
  )
})

// One measure in two-four for an instrument, with this event at its start.
function withEvent(instrument: Instrument, event: Event): Score {
  const score = newScore({
    id: 'marks',
    title: 'Marks',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 2, beatType: 4 },
    measures: 1,
  })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  return writeEvents(score, start, [event]).score
}

const HALF = { base: 'half', dots: 0 } as const
const C4 = { step: 'C', alter: 0, octave: 4 } as const
const E4 = { step: 'E', alter: 0, octave: 4 } as const

test("a piano's fingers, their sides, and a fermata are saved and opened the same", () => {
  const score = withEvent('piano', {
    duration: HALF,
    notes: [
      { ...C4, finger: 1 },
      { ...E4, finger: 3, fingerSide: 'below' },
    ],
    fermata: true,
    fermataSide: 'below',
  })
  const opened = scoreFromFile(scoreToFile(score), score.id)
  assert.deepEqual(opened, score)
  const [event] =
    opened.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.deepEqual(event, {
    duration: { base: 'half', dots: 0 },
    notes: [
      { step: 'C', alter: 0, octave: 4, finger: 1 },
      { step: 'E', alter: 0, octave: 4, finger: 3, fingerSide: 'below' },
    ],
    fermata: true,
    fermataSide: 'below',
  })
})

test("a guitar's fretting and plucking fingers, and a fermata on a rest, are saved and opened the same", () => {
  const plucked = withEvent('guitar', {
    duration: HALF,
    notes: [
      {
        step: 'E',
        alter: 0,
        octave: 2,
        finger: 0,
        pluck: 'p',
        pluckSide: 'below',
      },
    ],
  })
  assert.deepEqual(scoreFromFile(scoreToFile(plucked), plucked.id), plucked)
  const held = withEvent('recorder', {
    duration: HALF,
    notes: [],
    fermata: true,
  })
  assert.deepEqual(scoreFromFile(scoreToFile(held), held.id), held)
})

test('a slash on a beat, and one in a rhythm that is tied on, are saved and opened the same', () => {
  const onBeat = withEvent('guitar', {
    duration: HALF,
    notes: [],
    slash: 'beat',
  })
  const { score } = writeEvents(
    onBeat,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      { duration: HALF, notes: [], slash: 'beat' },
      { duration: HALF, notes: [], slash: 'rhythm', slashTied: true },
    ],
  )
  assert.deepEqual(scoreFromFile(scoreToFile(score), score.id), score)
})

// A score with something added to its first event, or to that event's note,
// that the editor would never write.
function broken(score: Score, marks: { note?: object; event?: object }) {
  const [part] = score.parts
  const [staff, ...lower] = part?.staves ?? []
  const [measure] = staff?.measures ?? []
  const [event] = measure?.voices[0]?.events ?? []
  const changed = {
    ...event,
    notes: event?.notes.map((note) => ({ ...note, ...marks.note })),
    ...marks.event,
  }
  const first = { measures: [{ ...measure, voices: [{ events: [changed] }] }] }
  return { ...score, parts: [{ ...part, staves: [first, ...lower] }] }
}

test('a file with a finger its instrument has not, a side with nothing to place, or a slash that is a note too is refused as damaged', () => {
  const on = (instrument: Instrument) =>
    withEvent(instrument, { duration: HALF, notes: [C4] })
  const damaged = [
    broken(on('piano'), { note: { finger: 0 } }),
    broken(on('piano'), { note: { finger: 6 } }),
    broken(on('piano'), { note: { finger: '1' } }),
    broken(on('piano'), { note: { finger: 1, fingerSide: 'left' } }),
    broken(on('piano'), { note: { fingerSide: 'above' } }),
    broken(on('piano'), { note: { pluck: 'p' } }),
    broken(on('piano'), { note: { fingerCircled: true } }),
    broken(on('piano'), { note: { finger: 1, fingerCircled: 'yes' } }),
    broken(on('piano'), { note: { inParentheses: 1 } }),
    broken(on('piano'), { note: { broughtOut: 'large' } }),
    broken(on('guitar'), { note: { finger: 1, fingerCircled: true } }),
    broken(on('guitar'), { note: { finger: 5 } }),
    broken(on('guitar'), { note: { finger: 1, fingerSide: 'above' } }),
    broken(on('guitar'), { note: { pluck: 'c' } }),
    broken(on('guitar'), { note: { pluck: 'p', pluckSide: 'under' } }),
    broken(on('guitar'), { note: { pluckSide: 'below' } }),
    broken(on('recorder'), { note: { finger: 1 } }),
    broken(on('recorder'), { note: { pluck: 'i' } }),
    broken(on('piano'), { event: { fermata: 'yes' } }),
    broken(on('piano'), { event: { slash: 'beat' } }),
    broken(on('piano'), { event: { notes: [], slash: 'every beat' } }),
    broken(on('piano'), {
      event: { notes: [], slash: 'beat', slashTied: true },
    }),
    broken(on('piano'), { event: { fermataSide: 'below' } }),
    broken(on('piano'), { event: { fermata: true, fermataSide: 'under' } }),
  ]
  for (const score of damaged) {
    const text = JSON.stringify({ format: 'gakufu', score })
    assert.throws(() => scoreFromFile(text, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
  // The same score with a finger its piano has opens.
  const fingered = broken(on('piano'), { note: { finger: 5 } })
  const text = JSON.stringify({ format: 'gakufu', score: fingered })
  assert.equal(
    scoreFromFile(text, 'id').parts[0]?.staves[0]?.measures[0]?.voices[0]
      ?.events[0]?.notes[0]?.finger,
    5,
  )
})

test('a pedal, a hairpin, tempo words, and every mark of a jump are saved and opened the same', () => {
  const score = withEvent('piano', {
    duration: HALF,
    notes: [C4],
    hairpinStart: 'diminuendo',
    hairpinEnd: true,
    pedalStart: true,
    pedalEnd: true,
  })
  const marked = {
    ...score,
    measures: score.measures.map((meta) => ({
      ...meta,
      tempo: 72,
      tempoWords: 'Andante',
      segno: true,
      coda: true,
      toCoda: true,
      fine: true,
      jump: 'dsAlCoda' as const,
    })),
  }
  assert.deepEqual(scoreFromFile(scoreToFile(marked), 'marks'), marked)
})

test('tempo words need no number, and are kept as written', () => {
  const plain = withEvent('recorder', { duration: HALF, notes: [C4] })
  for (const tempoWords of ['Allegro', 'rit.', 'a tempo', 'Con moto']) {
    const score = {
      ...plain,
      measures: plain.measures.map((meta) => ({ ...meta, tempoWords })),
    }
    assert.deepEqual(scoreFromFile(scoreToFile(score), 'marks'), score)
  }
})

test('a file with a pedal off a piano, a hairpin of no kind, tempo words that are empty or too long, or a jump of no kind is refused as damaged', () => {
  const on = (instrument: Instrument) =>
    withEvent(instrument, { duration: HALF, notes: [C4] })
  const withMeta = (meta: object) => {
    const score = on('piano')
    return {
      ...score,
      measures: score.measures.map((one) => ({ ...one, ...meta })),
    }
  }
  const damaged = [
    broken(on('recorder'), { event: { pedalStart: true } }),
    broken(on('guitar'), { event: { pedalEnd: true } }),
    broken(on('piano'), { event: { pedalStart: 'down' } }),
    broken(on('piano'), { event: { pedalEnd: 1 } }),
    broken(on('piano'), { event: { hairpinStart: 'louder' } }),
    broken(on('piano'), { event: { hairpinStart: true } }),
    broken(on('piano'), { event: { hairpinEnd: 'yes' } }),
    withMeta({ tempoWords: '' }),
    withMeta({ tempoWords: 7 }),
    withMeta({ tempoWords: ' Allegro' }),
    withMeta({ tempoWords: 'Allegro '.repeat(9).trim() }),
    withMeta({ segno: 'yes' }),
    withMeta({ coda: 1 }),
    withMeta({ toCoda: 'coda' }),
    withMeta({ fine: 'yes' }),
    withMeta({ jump: 'da capo' }),
    withMeta({ jump: true }),
  ]
  for (const score of damaged) {
    const text = JSON.stringify({ format: 'gakufu', score })
    assert.throws(() => scoreFromFile(text, 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a rest that is not printed is kept by a file, and refused where no voice has one: on a note, with a mark, alone, or in a first voice', () => {
  const second = { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 }
  const unprinted: Event = {
    duration: { base: 'quarter', dots: 0 },
    notes: [],
    hidden: true,
  }
  const sounding: Event = {
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'E', alter: 0, octave: 4 }],
  }
  const gapped = writeEvents(odeToJoy(), second, [unprinted, sounding]).score
  assert.deepEqual(scoreFromFile(scoreToFile(gapped), gapped.id), gapped)
  // The first measure with voices that no edit leaves.
  const wrong = (first: Event[], later: Event[]) =>
    produce(odeToJoy(), (draft) => {
      staffMeasureAt(draft, second).voices = [
        { events: first },
        { events: later },
      ]
    })
  const whole: Event = { ...sounding, duration: { base: 'whole', dots: 0 } }
  for (const score of [
    wrong([whole], [{ ...sounding, hidden: true }]),
    wrong([whole], [{ ...unprinted, dynamic: 'p' }, sounding]),
    wrong([whole], [unprinted]),
    wrong([unprinted, sounding], []),
  ]) {
    assert.throws(
      () => scoreFromFile(scoreToFile(score), score.id),
      ScoreFileError,
    )
  }
})

// The sample as a file, with these fields put into its first event, its first
// measure, and the score itself.
function fileWith(change: {
  event?: object
  meta?: object
  score?: object
}): string {
  const score = structuredClone(odeToJoy())
  const [meta] = score.measures
  const event = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
  assert.ok(meta && event)
  Object.assign(event, change.event)
  Object.assign(meta, change.meta)
  return JSON.stringify({
    format: 'gakufu',
    score: { ...score, ...change.score },
  })
}

test('a text or a list longer than any real score has is refused', () => {
  const lyric = (length: number) => ({ verse: 1, text: 'a'.repeat(length) })
  for (const [longest, tooLong] of [
    [
      { score: { title: 'a'.repeat(1000) } },
      { score: { title: 'a'.repeat(1001) } },
    ],
    [
      { score: { composer: 'a'.repeat(1000) } },
      { score: { composer: 'a'.repeat(1001) } },
    ],
    [
      { event: { lyrics: [lyric(1000)] } },
      { event: { lyrics: [lyric(1001)] } },
    ],
    [
      { event: { chordSymbol: 'a'.repeat(200) } },
      { event: { chordSymbol: 'a'.repeat(201) } },
    ],
    [
      { event: { lyrics: Array.from({ length: 20 }, () => lyric(1)) } },
      { event: { lyrics: Array.from({ length: 21 }, () => lyric(1)) } },
    ],
    [
      { event: { articulations: Array.from({ length: 5 }, () => 'accent') } },
      { event: { articulations: Array.from({ length: 6 }, () => 'accent') } },
    ],
    [
      { meta: { ending: Array.from({ length: 99 }, () => 1) } },
      { meta: { ending: Array.from({ length: 100 }, () => 1) } },
    ],
  ]) {
    assert.doesNotThrow(() => scoreFromFile(fileWith(longest ?? {}), 'id'))
    assert.throws(() => scoreFromFile(fileWith(tooLong ?? {}), 'id'), {
      message: 'This Gakufu file is damaged.',
    })
  }
})

test('a score of more than 200,000 notes and rests is refused, though each of its parts is not too long', () => {
  const tune = newScore({
    id: 'long',
    title: 'Long',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 10_000,
  })
  const [part] = tune.parts
  assert.ok(part)
  const parts = (count: number) =>
    scoreToFile({ ...tune, parts: Array.from({ length: count }, () => part) })
  assert.equal(scoreFromFile(parts(20), 'id').parts.length, 20)
  assert.throws(() => scoreFromFile(parts(21), 'id'), {
    message: 'This Gakufu file is damaged.',
  })
})

test('a file with fields that Gakufu does not have opens without them, wherever they are', () => {
  const junk = { junk: { of: ['a', 'later', 'Gakufu'] } }
  const place = { part: 0, staff: 0 }
  const lined = toggleOctaveLine(
    setSound(odeToJoy(), 0, 'flute'),
    place,
    { from: { measure: 0, tick: 0 }, to: { measure: 1, tick: 0 } },
    '8va',
  )
  const score = structuredClone(
    setClef(lined, { ...place, measure: 2 }, 'bass', 13440),
  )
  const spoil = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(spoil)
    if (typeof value !== 'object' || value === null) return value
    const fields = Object.entries(value).map(([name, held]) => [
      name,
      spoil(held),
    ])
    return { ...Object.fromEntries(fields), ...junk }
  }
  const spoilt = JSON.stringify({ format: 'gakufu', score: spoil(score) })
  assert.deepEqual(scoreFromFile(spoilt, score.id), score)
  // JSON can name this one, and an edit would take it for the event's own.
  const event = '{"duration":'
  const text = scoreToFile(score).replace(
    event,
    `{"__proto__":{"lyrics":"none"},"duration":`,
  )
  assert.notEqual(text, scoreToFile(score))
  const first = scoreFromFile(text, score.id).parts[0]?.staves[0]?.measures[0]
  assert.equal(
    Object.hasOwn(first?.voices[0]?.events[0] ?? {}, '__proto__'),
    false,
  )
})

test('a title and a composer are opened on one line and in their own order', () => {
  const opened = scoreFromFile(
    fileWith({
      score: {
        title: 'Ode\r\nto\u0000Joy',
        composer: '\u202eLudwig\u2066 van',
      },
    }),
    'id',
  )
  assert.equal(opened.title, 'Ode to Joy')
  assert.equal(opened.composer, 'Ludwig van')
})

test('a name longer than a file holds is cut to what it holds, and a character of two places is not cut in half', () => {
  assert.equal(textThatFits('title', 'a'.repeat(1000)), 'a'.repeat(1000))
  assert.equal(textThatFits('title', 'a'.repeat(1001)), 'a'.repeat(1000))
  assert.equal(textThatFits('composer', 'b'.repeat(1001)), 'b'.repeat(1000))
  assert.equal(textThatFits('title', 'a'.repeat(999) + '𝄞'), 'a'.repeat(999))
})

test('every import cuts a title and a composer’s name too long for a file, says so, and makes a score whose file opens', () => {
  const title = 'a'.repeat(1001)
  const composer = 'b'.repeat(1001)
  const musicXml =
    `<score-partwise><movement-title>${title}</movement-title>` +
    `<identification><creator type="composer">${composer}</creator>` +
    '</identification><part-list><score-part id="P1"/></part-list>' +
    '<part id="P1"><measure number="1"><attributes><divisions>1</divisions>' +
    '</attributes><note><pitch><step>C</step><octave>4</octave></pitch>' +
    '<duration>4</duration><type>whole</type></note></measure></part>' +
    '</score-partwise>'
  // A first track that only names the piece, in 1,001 letters, and a second
  // with one note.
  const track = (data: string) =>
    `4d54726b${(data.length / 2).toString(16).padStart(8, '0')}${data}`
  const midi = Buffer.from(
    '4d54686400000006000100020060' +
      track(`00ff038769${'61'.repeat(1001)}00ff2f00`) +
      track('00903c4060803c0000ff2f00'),
    'hex',
  )
  const tab =
    `{title: ${title}}\n{composer: ${composer}}\n\n` +
    'e|--0--2--3--|\nB|-----------|\nG|-----------|\n' +
    'D|-----------|\nA|-----------|\nE|-----------|\n'
  const CUT = 'A title or a composer’s name, cut: it was too long'
  for (const { score, report } of [
    importMusicXml(musicXml, 'xml'),
    importMidi(new Uint8Array(midi), 'midi'),
    importGuitarText(tab, 'tab', () => undefined),
  ]) {
    assert.equal(score.title, 'a'.repeat(1000), score.id)
    assert.equal(
      report.items.filter(({ what }) => what === CUT).length,
      1,
      score.id,
    )
    const opened = scoreFromFile(scoreToFile(score), 'opened')
    assert.equal(opened.title, 'a'.repeat(1000), score.id)
    if (score.id !== 'midi') {
      assert.equal(opened.composer, 'b'.repeat(1000), score.id)
    }
  }
})

// A piano score of two measures in two-four whose upper staff has these
// octave lines, as they are in a file.
function withOctaveLines(octaveLines: unknown): unknown {
  const score = newScore({
    id: 'lines',
    title: 'Lines',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 2, beatType: 4 },
    measures: 2,
  })
  const [part] = score.parts
  const [upper, lower] = part?.staves ?? []
  return {
    ...score,
    parts: [{ ...part, staves: [{ ...upper, octaveLines }, lower] }],
  }
}

const QUARTER = 6720

test('a score with octave lines saves and opens as it was', () => {
  const score = withOctaveLines([
    {
      kind: '8va',
      from: { measure: 0, tick: 0 },
      to: { measure: 0, tick: QUARTER },
    },
    {
      kind: '15mb',
      from: { measure: 0, tick: QUARTER },
      to: { measure: 1, tick: 0 },
    },
    {
      kind: '8vb',
      from: { measure: 1, tick: 0 },
      // The end of the last measure, said as the start of one after it.
      to: { measure: 2, tick: 0 },
    },
  ])
  const text = JSON.stringify({ format: 'gakufu', score })
  assert.deepEqual(scoreFromFile(text, 'lines'), score)
  assert.equal(scoreToFile(scoreFromFile(text, 'lines')), text)
})

test('a file with an octave line of no kind, without an end, backwards, over another, or past its measures is refused as damaged', () => {
  const start = { measure: 0, tick: 0 }
  const later = { measure: 1, tick: QUARTER }
  const damaged = [
    'none',
    [{ kind: '8', from: start, to: later }],
    [{ kind: '8va', from: start }],
    [{ kind: '8va', from: later, to: start }],
    [{ kind: '8va', from: start, to: start }],
    [
      { kind: '8va', from: start, to: later },
      {
        kind: '8vb',
        from: { measure: 1, tick: 0 },
        to: { measure: 1, tick: 2 * QUARTER },
      },
    ],
    [{ kind: '8va', from: start, to: { measure: 2, tick: QUARTER } }],
    [{ kind: '8va', from: start, to: { measure: 3, tick: 0 } }],
    [{ kind: '8va', from: start, to: { measure: 1, tick: 0.5 } }],
    [{ kind: '8va', from: { measure: -1, tick: 0 }, to: later }],
  ]
  for (const octaveLines of damaged) {
    const score = withOctaveLines(octaveLines)
    assert.throws(
      () => scoreFromFile(JSON.stringify({ format: 'gakufu', score }), 'lines'),
      { message: 'This Gakufu file is damaged.' },
      JSON.stringify(octaveLines),
    )
  }
})

test('the text over and under the music is kept in a file line by line, and one that is empty, too long, or could be shown as another than it is, is refused as damaged', () => {
  const text = 'Play it again in E♭ and in F.\n\nSlowly at first.'
  const written = setScoreText(odeToJoy(), 'above', `  ${text}\r\n`)
  const score = setScoreText(written, 'below', 'Then faster.')
  const opened = scoreFromFile(scoreToFile(score), 'id')
  assert.equal(opened.textAbove, text)
  assert.equal(opened.textBelow, 'Then faster.')
  assert.equal(setScoreText(opened, 'above', ' ').textAbove, undefined)
  for (const textAbove of ['', 'a'.repeat(5001), '\u202etxet', 'a\u0000b', 4]) {
    assert.throws(
      () => scoreFromFile(fileWith({ score: { textAbove } }), 'id'),
      {
        message: 'This Gakufu file is damaged.',
      },
    )
  }
})
