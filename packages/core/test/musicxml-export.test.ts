// Exporting a score, checked in the text written and by importing it
// again.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { produce } from 'immer'
import {
  eventAt,
  exportMusicXml,
  guitarStudy,
  importMusicXml,
  layVerses,
  newScore,
  NO_SHARPS_OR_FLATS,
  pitchFromMidi,
  setNotes,
  readMxl,
  readVerses,
  setChordSymbol,
  setClef,
  setFinger,
  setLineBreaks,
  setLyric,
  setMeasureMeta,
  setPluck,
  setScoreText,
  staffMeasureAt,
  sungPlaces,
  toggleFermata,
  toggleHairpin,
  toggleLineStart,
  toggleOctaveLine,
  togglePedal,
  writeEvents,
  writeMxl,
  type Event,
  type Jump,
  type MeasureMeta,
  type Note,
  type Part,
  type Score,
  type Step,
} from '../src/index.ts'

const FIRST = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
const START = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }

describe('chord symbols survive export and import', () => {
  const score = newScore({
    id: 'id',
    title: 'Chords',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  for (const symbol of [
    'F#m7b5/C',
    'CM7',
    'Bb7b9#11',
    'Cadd9',
    'C6/9',
    'G7sus4',
    'N.C.',
    'x & <y>',
  ]) {
    test(symbol, () => {
      const xml = exportMusicXml(setChordSymbol(score, FIRST, symbol))
      const again = importMusicXml(xml, 'id').score
      assert.equal(eventAt(again, FIRST).chordSymbol, symbol)
    })
  }
})

test('a chord symbol is exported as the chord it names', () => {
  const score = setChordSymbol(guitarStudy(), FIRST, 'Bb7b9/D')
  const compact = exportMusicXml(score).replace(/>\s+</g, '><')
  const harmony = /<harmony>.*?<\/harmony>/.exec(compact)?.[0]
  assert.equal(
    harmony,
    '<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root>' +
      '<kind text="7">dominant</kind><bass><bass-step>D</bass-step></bass>' +
      '<degree><degree-value>9</degree-value><degree-alter>-1</degree-alter>' +
      '<degree-type>add</degree-type></degree><staff>1</staff></harmony>',
  )
})

test('a title and a lyric with markup characters survive', () => {
  const score = {
    ...setLyric(guitarStudy(), FIRST, 1, 'rock&<roll>'),
    title: 'Salt & "Pepper" <live>',
  }
  const again = importMusicXml(exportMusicXml(score), score.id).score
  assert.equal(again.title, 'Salt & "Pepper" <live>')
  assert.deepEqual(eventAt(again, FIRST).lyrics, [
    { verse: 1, text: 'rock&<roll>' },
  ])
})

test('a guitar part under a plain treble clef is not moved', () => {
  const score = setClef(
    guitarStudy(),
    { part: 0, staff: 0, measure: 0 },
    'treble',
  )
  const again = importMusicXml(exportMusicXml(score), score.id).score
  assert.deepEqual(again.parts[0]?.staves, score.parts[0]?.staves)
})

describe('a guitar part survives export and import', () => {
  const study = guitarStudy()
  const setGuitar = (settings: Partial<Part>): Score => ({
    ...study,
    parts: study.parts.map((part) => ({ ...part, ...settings })),
  })
  const bareNotes = guitarStudy()
  for (const { staves } of bareNotes.parts) {
    for (const { measures } of staves) {
      for (const event of measures.flatMap((m) => m.voices[0]?.events ?? [])) {
        event.notes = event.notes.map(({ step, alter, octave }) => ({
          step,
          alter,
          octave,
        }))
      }
    }
  }
  const DROP_D = [38, 45, 50, 55, 59, 64]
  for (const [name, score] of [
    ['with tablature', study],
    ['with tablature and no places on the neck of its own', bareNotes],
    ['with a capo', setGuitar({ capo: 3 })],
    ['in drop D', setGuitar({ tuning: DROP_D })],
    ['with four strings', setGuitar({ tuning: [28, 33, 38, 43] })],
  ] as const) {
    test(name, () => {
      const again = importMusicXml(exportMusicXml(score), score.id)
      assert.deepEqual(again.score, score)
      assert.deepEqual(again.report.items, [])
    })
  }
})

test('tablature is exported as a staff with its strings and frets', () => {
  const compact = exportMusicXml(guitarStudy()).replace(/>\s+</g, '><')
  assert.match(compact, /<staves>2<\/staves>/)
  assert.match(
    compact,
    /<clef number="2"><sign>TAB<\/sign><line>5<\/line><\/clef>/,
  )
  assert.match(
    compact,
    /<staff-details number="2"><staff-lines>6<\/staff-lines><staff-tuning/,
  )
  assert.match(
    compact,
    new RegExp(
      '<voice>3</voice><type>eighth</type><staff>2</staff><notations>' +
        '<technical><string>5</string><fret>0</fret></technical></notations>',
    ),
  )
})

test('two voices struck together keep where the tablature has them, those with no place of their own and those with one', () => {
  const quarter = (midi: number, place: Partial<Note> = {}): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ ...pitchFromMidi(midi, NO_SHARPS_OR_FLATS), ...place }],
  })
  const guitar = newScore({
    id: 'id',
    title: 'Two voices',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 2, beatType: 4 },
    measures: 1,
  })
  const upper = writeEvents(guitar, START, [
    quarter(60),
    quarter(60, { string: 3, fret: 5 }),
  ])
  const { score } = writeEvents(upper.score, { ...START, voice: 1 }, [
    quarter(59),
    quarter(59),
  ])
  const again = importMusicXml(exportMusicXml(score), score.id)
  assert.deepEqual(again.score, score)
  assert.deepEqual(again.report.items, [])
})

test('a recorder keeps its size, and its fingering system is left out', () => {
  const score = newScore({
    id: 'id',
    title: 'Recorder',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const german: Score = {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      recorder: { size: 'alto', system: 'german' },
    })),
  }
  const xml = exportMusicXml(german)
  assert.doesNotMatch(xml, /german/i)
  assert.deepEqual(importMusicXml(xml, 'id').score.parts[0]?.recorder, {
    size: 'alto',
    system: 'baroque',
  })
})

test("a soprano recorder's octave clef survives export and import", () => {
  const score = writeEvents(
    newScore({
      id: 'id',
      title: 'Recorder',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'whole', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 5 }],
      },
    ],
  ).score
  const xml = exportMusicXml(score)
  assert.match(
    xml,
    /<sign>G<\/sign>\s*<line>2<\/line>\s*<clef-octave-change>1</,
  )
  assert.match(xml, /<step>C<\/step>\s*<octave>5<\/octave>/)
  const again = importMusicXml(xml, score.id).score
  assert.deepEqual(again.parts[0]?.staves, score.parts[0]?.staves)
})

test('a clef that changes inside a measure is exported at its time, and imports the same', () => {
  const quarters = (octave: number): Event[] =>
    (['C', 'D', 'E', 'F'] as const).map((step) => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [{ step, alter: 0, octave }],
    }))
  const piano = newScore({
    id: 'id',
    title: 'Clefs',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const lower = { part: 0, staff: 1, measure: 0 }
  const noted = writeEvents(
    writeEvents(piano, START, quarters(5)).score,
    { ...lower, voice: 0, tick: 0 },
    quarters(3),
  ).score
  const score = setClef(noted, lower, 'treble', 13440)
  const xml = exportMusicXml(score)
  assert.match(
    xml,
    /<backup>\s*<duration>13440<\/duration>\s*<\/backup>\s*<attributes>\s*<clef number="2">\s*<sign>G<\/sign>\s*<line>2<\/line>\s*<\/clef>\s*<\/attributes>\s*<forward>\s*<duration>13440<\/duration>/,
  )
  const again = importMusicXml(xml, score.id)
  assert.deepEqual(again.score.parts[0]?.staves, score.parts[0]?.staves)
  assert.deepEqual(again.report.items, [])
})

test('two voices of whole notes keep their places, though the second is the higher', () => {
  const whole = (step: 'C' | 'G'): Event => ({
    duration: { base: 'whole', dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
  })
  const score = produce(guitarStudy(), (draft) => {
    staffMeasureAt(draft, FIRST).voices = [
      { events: [whole('C')] },
      { events: [whole('G')] },
    ]
  })
  const again = importMusicXml(exportMusicXml(score), 'id').score
  assert.deepEqual(
    staffMeasureAt(again, FIRST).voices.map(
      ({ events }) => events[0]?.notes[0]?.step,
    ),
    ['C', 'G'],
  )
})

test('syllables are exported by their place in the word', () => {
  let score = newScore({
    id: 'id',
    title: 'Word',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 4,
  })
  for (const [measure, typed] of ['glo-', 'ri-', 'a', 'sing'].entries()) {
    const at = { part: 0, staff: 0, measure, voice: 0, event: 0 }
    score = setLyric(score, at, 1, typed)
  }
  assert.deepEqual(exportMusicXml(score).match(/<syllabic>\w+/g), [
    '<syllabic>begin',
    '<syllabic>middle',
    '<syllabic>end',
    '<syllabic>single',
  ])
})

test('a held syllable is exported with where its line starts and ends, and imported held as long', () => {
  let score = newScore({
    id: 'id',
    title: 'Held',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const quarters = (['C', 'D', 'E', 'F'] as const).map((step): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step, alter: 0, octave: 5 }],
  }))
  score = writeEvents(score, START, quarters).score
  const voice = { part: 0, staff: 0, measure: 0, voice: 0 }
  score = layVerses(score, sungPlaces(score, voice), readVerses('oh__ my'))
  const xml = exportMusicXml(score)
  const onOneLine = xml.replaceAll(/>\s+</g, '><')
  assert.deepEqual(onOneLine.match(/<lyric.*?<\/lyric>/g), [
    '<lyric number="1"><syllabic>single</syllabic><text>oh</text>' +
      '<extend type="start"/></lyric>',
    '<lyric number="1"><extend type="stop"/></lyric>',
    '<lyric number="1"><syllabic>single</syllabic><text>my</text></lyric>',
  ])
  assert.ok(!xml.includes('<slur'))
  assert.deepEqual(importMusicXml(xml, 'id').score, score)
})

test('a tempo keeps the note it is counted in through export and import', () => {
  const jig = newScore({
    id: 'id',
    title: 'Jig',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 6, beatType: 8 },
    measures: 1,
  })
  const inBeats = setMeasureMeta(jig, 0, { tempo: 90 })
  const xml = exportMusicXml(inBeats).replace(/>\s+</g, '><')
  assert.match(
    xml,
    /<beat-unit>quarter<\/beat-unit><beat-unit-dot\/><per-minute>60</,
  )
  assert.match(xml, /<sound tempo="90"\/>/)
  assert.deepEqual(importMusicXml(xml, 'id').score.measures, inBeats.measures)

  const inEighths = {
    ...inBeats,
    measures: inBeats.measures.map((meta) => ({
      ...meta,
      tempoBeat: { base: 'eighth' as const, dots: 0 as const },
    })),
  }
  assert.deepEqual(
    importMusicXml(exportMusicXml(inEighths), 'id').score.measures,
    inEighths.measures,
  )
})

describe('.mxl files', () => {
  test('hold the text they were written with', () => {
    assert.equal(readMxl(writeMxl('<a>楽譜</a>')), '<a>楽譜</a>')
  })

  test('that would unzip to more than memory holds are refused', () => {
    const archive = writeMxl('<a/>')
    // Each record of the archive's directory starts with these four bytes.
    // It has how the entry is packed at byte 10, where 0 is not at all, and
    // its size unzipped at byte 24.
    const directory = new DataView(archive.buffer, archive.byteOffset)
    for (let at = 0; at < archive.length - 28; at += 1) {
      if (directory.getUint32(at) === 0x504b0102) {
        directory.setUint16(at + 10, 0)
        directory.setUint32(at + 24, 4_000_000_000, true)
      }
    }
    assert.throws(() => readMxl(archive), {
      name: 'MusicXmlError',
      message: 'The score in the .mxl archive is too large.',
    })
  })

  test('that are no archive, or name no score, are refused', () => {
    assert.throws(() => readMxl(strToU8('not a zip')), {
      name: 'MusicXmlError',
      message: 'The file is not a readable .mxl archive.',
    })
    assert.throws(
      () => readMxl(zipSync({ 'score.xml': strToU8('<score-partwise/>') })),
      {
        name: 'MusicXmlError',
        message: 'The .mxl archive has no META-INF/container.xml.',
      },
    )
  })
})

describe('fingerings and fermatas survive export and import', () => {
  const quarter = { base: 'quarter', dots: 0 } as const
  const half = { base: 'half', dots: 0 } as const

  test('a piano keeps each finger, a crossing hand, and each fermata', () => {
    const piano = newScore({
      id: 'id',
      title: 'Hands',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const upper = writeEvents(piano, START, [
      {
        duration: quarter,
        notes: [
          { step: 'C', alter: 0, octave: 4, finger: 1 },
          { step: 'E', alter: 0, octave: 4, finger: 3 },
          { step: 'G', alter: 0, octave: 4, finger: 5 },
        ],
      },
      {
        duration: quarter,
        notes: [
          { step: 'A', alter: 0, octave: 4, finger: 2, fingerSide: 'below' },
        ],
      },
      {
        duration: quarter,
        notes: [{ step: 'B', alter: 0, octave: 4 }],
        fermata: true,
      },
      { duration: quarter, notes: [], fermata: true, fermataSide: 'below' },
    ]).score
    const score = writeEvents(upper, { ...START, staff: 1 }, [
      {
        duration: half,
        notes: [{ step: 'C', alter: 0, octave: 3, finger: 5 }],
      },
      {
        duration: half,
        notes: [
          { step: 'G', alter: 0, octave: 3, finger: 1, fingerSide: 'above' },
        ],
        fermata: true,
      },
    ]).score
    const again = importMusicXml(exportMusicXml(score), score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(again.report.items, [])
  })

  test('a piano keeps the circle round a finger, and any note its parentheses and its larger head', () => {
    const marked = {
      step: 'E',
      alter: 0,
      octave: 4,
      inParentheses: true,
      broughtOut: true,
    } as const
    const chord = {
      duration: half,
      notes: [
        { step: 'C', alter: 0, octave: 4, finger: 1, fingerCircled: true },
        marked,
        { step: 'G', alter: 0, octave: 4, finger: 5 },
      ],
    } satisfies Event
    const piano = newScore({
      id: 'id',
      title: 'Marks',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const { score } = writeEvents(piano, START, [
      chord,
      { duration: half, notes: [marked] },
    ])
    const xml = exportMusicXml(score)
    // An enclosure is no attribute of a fingering in MusicXML.
    assert.ok(!xml.includes('enclosure'))
    const again = importMusicXml(xml, score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(
      again.report.items.map(({ what }) => what),
      ['Notes in parentheses, now silent'],
    )
  })

  test('two voices on a staff keep theirs, each on its own side', () => {
    const piano = newScore({
      id: 'id',
      title: 'Two',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 2, beatType: 4 },
      measures: 1,
    })
    const upper = writeEvents(piano, START, [
      {
        duration: half,
        notes: [{ step: 'G', alter: 0, octave: 4, finger: 5 }],
        fermata: true,
      },
    ]).score
    const score = writeEvents(upper, { ...START, voice: 1 }, [
      {
        duration: quarter,
        notes: [{ step: 'C', alter: 0, octave: 4, finger: 1 }],
      },
      {
        duration: quarter,
        notes: [
          { step: 'D', alter: 0, octave: 4, finger: 2, fingerSide: 'above' },
        ],
        fermata: true,
        fermataSide: 'above',
      },
    ]).score
    const again = importMusicXml(exportMusicXml(score), score.id)
    const written = { part: 0, staff: 0, measure: 0 }
    assert.deepEqual(
      staffMeasureAt(again.score, written),
      staffMeasureAt(score, written),
    )
    assert.deepEqual(again.report.items, [])
  })

  test('a guitar keeps its fretting and plucking fingers beside its tablature', () => {
    const second = { ...FIRST, event: 1 }
    let score = setFinger(guitarStudy(), FIRST, 0, 0)
    score = setPluck(score, FIRST, 0, 'p')
    score = setFinger(score, second, 0, 3)
    score = setPluck(score, { ...FIRST, event: 2 }, 0, 'm')
    score = toggleFermata(score, [second])
    // The thumb's letter stands under its note, away from the fingers'.
    score = produce(score, (draft) => {
      const [note] = eventAt(draft, FIRST).notes
      if (note) note.pluckSide = 'below'
    })
    const again = importMusicXml(exportMusicXml(score), score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(again.report.items, [])
  })
})

test('a finger is exported on its note and a fermata on its event', () => {
  const piano = newScore({
    id: 'id',
    title: 'Marks',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 2, beatType: 4 },
    measures: 1,
  })
  const score = writeEvents(piano, START, [
    {
      duration: { base: 'quarter', dots: 0 },
      notes: [{ step: 'C', alter: 0, octave: 4, finger: 1 }],
      fermata: true,
    },
    {
      duration: { base: 'quarter', dots: 0 },
      notes: [
        { step: 'D', alter: 0, octave: 4, finger: 2, fingerSide: 'below' },
      ],
      fermata: true,
      fermataSide: 'below',
    },
  ]).score
  const compact = exportMusicXml(score).replace(/>\s+</g, '><')
  assert.deepEqual(compact.match(/<notations>.*?<\/notations>/g), [
    '<notations><fermata type="upright"/><technical>' +
      '<fingering placement="above">1</fingering></technical></notations>',
    '<notations><fermata type="inverted"/><technical>' +
      '<fingering placement="below">2</fingering></technical></notations>',
  ])
})

test("a guitar's fingers are exported on the notes, not again on the tablature", () => {
  let score = setFinger(guitarStudy(), FIRST, 0, 2)
  score = setPluck(score, FIRST, 0, 'i')
  const compact = exportMusicXml(score).replace(/>\s+</g, '><')
  assert.deepEqual(compact.match(/<fingering.*?<\/fingering>/g), [
    '<fingering>2</fingering>',
  ])
  assert.deepEqual(compact.match(/<pluck.*?<\/pluck>/g), [
    '<pluck placement="above">i</pluck>',
  ])
})

describe('pedals, hairpins, tempo words, and jumps survive export and import', () => {
  const quarter = {
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 4 }],
  } as const
  const at = (measure: number, event: number, staff = 0) => ({
    ...FIRST,
    staff,
    measure,
    event,
  })
  // Three measures of quarter notes for an instrument, on its last staff.
  const quarters = (instrument: 'piano' | 'recorder') => {
    const empty = newScore({
      id: 'id',
      title: 'Marks',
      instrument,
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 3,
    })
    const staff = instrument === 'piano' ? 1 : 0
    return writeEvents(empty, { ...START, staff }, Array(12).fill(quarter))
      .score
  }
  const sameAgain = (score: Score) => {
    const again = importMusicXml(exportMusicXml(score), score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(again.report.items, [])
  }

  test('a pedal, a retake across a barline, a pedal on one note, and one held to the end', () => {
    let score = togglePedal(quarters('piano'), at(0, 0, 1), at(0, 3, 1))
    score = togglePedal(score, at(1, 0, 1), at(1, 1, 1))
    score = togglePedal(score, at(1, 3, 1), at(1, 3, 1))
    score = togglePedal(score, at(2, 2, 1), at(2, 3, 1))
    sameAgain(score)
  })

  test('a pedal that ends with a voice that the next measure has not', () => {
    const half: Event = {
      duration: { base: 'half', dots: 0 },
      notes: [{ step: 'A', alter: 0, octave: 2 }],
    }
    const written = writeEvents(
      quarters('piano'),
      { ...START, staff: 1, voice: 1 },
      [half, { ...half, duration: { base: 'quarter', dots: 0 } }],
    ).score
    const second = (event: number) => ({ ...at(0, event, 1), voice: 1 })
    sameAgain(togglePedal(written, second(0), second(1)))
  })

  test('a crescendo across a barline, a diminuendo right after it, and a hairpin under one note', () => {
    let score = toggleHairpin(
      quarters('recorder'),
      at(0, 1),
      at(1, 0),
      'crescendo',
    )
    score = toggleHairpin(score, at(1, 1), at(1, 3), 'diminuendo')
    score = toggleHairpin(score, at(2, 3), at(2, 3), 'crescendo')
    sameAgain(score)
  })

  test('a hairpin and a pedal on a piano, in both staves', () => {
    let score = toggleHairpin(
      quarters('piano'),
      at(0, 0, 1),
      at(0, 3, 1),
      'diminuendo',
    )
    score = togglePedal(score, at(0, 0, 0), at(1, 0, 0))
    sameAgain(score)
  })

  test('two hairpins at the same time in the two voices of a staff', () => {
    const half = {
      duration: { base: 'half', dots: 0 },
      notes: [{ step: 'A', alter: 0, octave: 3 }],
    } as const
    const written = writeEvents(
      quarters('recorder'),
      { ...START, voice: 1 },
      Array(6).fill(half),
    ).score
    const second = (event: number) => ({ ...at(0, event), voice: 1 })
    let score = toggleHairpin(written, at(0, 0), at(0, 3), 'crescendo')
    score = toggleHairpin(score, second(0), second(1), 'diminuendo')
    sameAgain(score)
  })

  const tempos: [string, Partial<MeasureMeta>][] = [
    ['a word that names a tempo', { tempoWords: 'Allegro' }],
    ['a word with a number', { tempoWords: 'Andante', tempo: 72 }],
    [
      'a word with a number that is not its own',
      { tempoWords: 'Allegro', tempo: 120 },
    ],
    [
      'words that name no tempo, with a number',
      { tempoWords: 'Con moto', tempo: 96 },
    ],
    ['rit.', { tempoWords: 'rit.' }],
    ['rit. from a number', { tempoWords: 'rit.', tempo: 144 }],
    ['accel.', { tempoWords: 'accel.' }],
    ['a tempo', { tempoWords: 'a tempo' }],
  ]
  for (const [name, mark] of tempos) {
    test(`tempo words: ${name}`, () => {
      sameAgain(setMeasureMeta(quarters('recorder'), 1, mark))
    })
  }

  const jumps: Jump[] = [
    'dc',
    'dcAlFine',
    'dcAlCoda',
    'ds',
    'dsAlFine',
    'dsAlCoda',
  ]
  for (const jump of jumps) {
    test(`a jump: ${jump}, with the signs and words it goes by`, () => {
      let score = setMeasureMeta(quarters('piano'), 0, { segno: true })
      score = setMeasureMeta(score, 0, { toCoda: true, fine: true })
      score = setMeasureMeta(score, 1, { jump })
      sameAgain(setMeasureMeta(score, 2, { coda: true }))
    })
  }
})

test('a pedal is exported as its line, with a change where the foot retakes', () => {
  const piano = newScore({
    id: 'id',
    title: 'Pedal',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const half: Event = {
    duration: { base: 'half', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 3 }],
  }
  const lower = { ...FIRST, staff: 1 }
  let score = writeEvents(piano, { ...START, staff: 1 }, [half, half]).score
  score = togglePedal(score, lower, lower)
  score = togglePedal(score, { ...lower, event: 1 }, { ...lower, event: 1 })
  const xml = exportMusicXml(score)
  assert.deepEqual(xml.match(/<pedal [^>]*>/g), [
    '<pedal type="start" line="yes"/>',
    '<pedal type="change" line="yes"/>',
    '<pedal type="stop" line="yes"/>',
  ])
})

test('a jump tells a player where to go, and tempo words how fast they are', () => {
  const score = newScore({
    id: 'id',
    title: 'Jumps',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  let marked = setMeasureMeta(score, 0, { segno: true, tempoWords: 'Adagio' })
  marked = setMeasureMeta(marked, 1, { jump: 'dsAlFine', fine: true })
  const xml = exportMusicXml(marked)
  assert.deepEqual(xml.match(/<sound [^>]*>/g), [
    '<sound segno="segno"/>',
    '<sound tempo="71"/>',
    '<sound fine="yes"/>',
    '<sound dalsegno="segno"/>',
  ])
  assert.deepEqual(xml.match(/<words>[^<]*<\/words>/g), [
    '<words>Adagio</words>',
    '<words>Fine</words>',
    '<words>D.S. al Fine</words>',
  ])
})

test('time a second voice leaves unprinted is exported as a move forward, and imports unprinted', () => {
  const score = newScore({
    id: 'gap',
    title: 'Gap',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const upper = { part: 0, staff: 0, measure: 0 }
  const sounding = (step: 'C' | 'E', base: 'whole' | 'quarter'): Event => ({
    duration: { base, dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
  })
  const gapped = produce(score, (draft) => {
    staffMeasureAt(draft, upper).voices = [
      { events: [sounding('E', 'whole')] },
      {
        events: [
          { duration: { base: 'half', dots: 0 }, notes: [], hidden: true },
          sounding('C', 'quarter'),
        ],
      },
    ]
  })
  const xml = exportMusicXml(gapped)
  assert.match(
    xml,
    /<forward>\s*<duration>13440<\/duration>\s*<voice>2<\/voice>\s*<staff>1<\/staff>\s*<\/forward>/,
  )
  const again = importMusicXml(xml, gapped.id)
  assert.deepEqual(
    staffMeasureAt(again.score, upper).voices,
    staffMeasureAt(gapped, upper).voices,
  )
  assert.deepEqual(again.report.items, [])
})

test('a tuplet with time that is not printed in it has its bracket over the notes that are', () => {
  const inTriplet = (step?: 'C' | 'D'): Event => ({
    duration: { base: 'eighth', dots: 0, tuplet: { actual: 3, normal: 2 } },
    notes: step ? [{ step, alter: 0, octave: 4 }] : [],
    ...(!step && { hidden: true }),
  })
  const score = produce(
    newScore({
      id: 'id',
      title: 'Triplet',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
    (draft) => {
      const first = { part: 0, staff: 0, measure: 0 }
      staffMeasureAt(draft, first).voices.push({
        events: [inTriplet(), inTriplet('C'), inTriplet('D')],
      })
    },
  )
  const xml = exportMusicXml(score)
  assert.deepEqual(xml.match(/<tuplet [^>]*>/g), [
    '<tuplet type="start"/>',
    '<tuplet type="stop"/>',
  ])
  assert.ok(xml.indexOf('<step>C') < xml.indexOf('<tuplet type="start"'))
  assert.ok(xml.indexOf('<step>D') < xml.indexOf('<tuplet type="stop"'))
})

test('a guitar chord with one pitch on two strings keeps both, with its tablature and without', () => {
  const notes = [
    { step: 'A', alter: 0, octave: 3, string: 3, fret: 2 },
    { step: 'A', alter: 0, octave: 3, string: 2, fret: 0 },
  ] as const
  const empty = newScore({
    id: 'unison',
    title: 'Unison',
    instrument: 'guitar',
    key: { fifths: 2, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const strummed = setNotes(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
    notes.map((note) => ({ ...note })),
  )
  for (const showTab of [true, false]) {
    const score = {
      ...strummed,
      parts: strummed.parts.map((part) => ({
        ...part,
        tuning: [38, 45, 50, 55, 57, 62],
        showTab,
      })),
    }
    const { score: back, report } = importMusicXml(exportMusicXml(score), 'b')
    const [event] =
      back.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
    assert.deepEqual(event?.notes, notes)
    assert.deepEqual(report.items, [])
  }
})

test('of one pitch on two strings of a guitar chord, the one that leads on or is slid into is still that one', () => {
  // D3 on the fifth string and the fourth, and E4 on the second and the first.
  const low = { step: 'D', alter: 0, octave: 3 } as const
  const high = { step: 'E', alter: 0, octave: 4 } as const
  const chords: Note[][] = [
    [
      { ...low, string: 5, fret: 5 },
      { ...low, string: 4, fret: 0, legato: 'hammerOn' },
    ],
    [{ step: 'E', alter: 0, octave: 3, string: 4, fret: 2 }],
    [
      { ...high, string: 2, fret: 5 },
      { ...high, string: 1, fret: 0, slideIn: 'up' },
    ],
    [],
  ]
  const empty = newScore({
    id: 'unison',
    title: 'Unison',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const { score } = writeEvents(
    empty,
    START,
    chords.map((notes) => ({ duration: { base: 'quarter', dots: 0 }, notes })),
  )
  for (const showTab of [true, false]) {
    const { score: back, report } = importMusicXml(
      exportMusicXml({
        ...score,
        parts: score.parts.map((part) => ({ ...part, showTab })),
      }),
      'back',
    )
    const events = back.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
    assert.deepEqual(
      events?.map(({ notes }) => notes),
      chords,
    )
    assert.deepEqual(report.items, [])
  }
})

describe('octave lines survive export and import', () => {
  const QUARTER = 6720
  const quarter = {
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 6 }],
  } as const
  const at = (measure: number, quarters: number) => ({
    measure,
    tick: quarters * QUARTER,
  })
  // Three measures of quarter notes on each staff of a piano.
  const empty = newScore({
    id: 'id',
    title: 'Lines',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 3,
  })
  const piano = [0, 1].reduce(
    (score, staff) =>
      writeEvents(score, { ...START, staff }, Array(12).fill(quarter)).score,
    empty,
  )
  const UPPER = { part: 0, staff: 0 }
  const LOWER = { part: 0, staff: 1 }

  test('an 8va is written as a shift down over the staff and an 8vb as a shift up under it, each with its stop', () => {
    let score = toggleOctaveLine(
      piano,
      UPPER,
      { from: at(0, 1), to: at(0, 3) },
      '8va',
    )
    score = toggleOctaveLine(
      score,
      LOWER,
      { from: at(0, 0), to: at(0, 2) },
      '8vb',
    )
    const compact = exportMusicXml(score).replace(/>\s+</g, '><')
    assert.deepEqual(
      compact.match(
        /<direction placement="\w+"><direction-type><octave-shift.*?<\/direction>/g,
      ),
      [
        '<direction placement="above"><direction-type><octave-shift type="down" size="8" number="1"/></direction-type><staff>1</staff></direction>',
        '<direction placement="above"><direction-type><octave-shift type="stop" size="8" number="1"/></direction-type><staff>1</staff></direction>',
        '<direction placement="below"><direction-type><octave-shift type="up" size="8" number="2"/></direction-type><staff>2</staff></direction>',
        '<direction placement="below"><direction-type><octave-shift type="stop" size="8" number="2"/></direction-type><staff>2</staff></direction>',
      ],
    )
    // Every note is written where it sounds.
    assert.deepEqual(
      new Set(compact.match(/<octave>\d<\/octave>/g)),
      new Set(['<octave>6</octave>']),
    )
  })

  const sameAgain = (score: Score) => {
    const again = importMusicXml(exportMusicXml(score), score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(again.report.items, [])
  }

  test('a line of each kind, inside a measure, across barlines, up to a barline, and to the end', () => {
    let score = toggleOctaveLine(
      piano,
      UPPER,
      { from: at(0, 1), to: at(0, 3) },
      '8va',
    )
    score = toggleOctaveLine(
      score,
      UPPER,
      { from: at(0, 3), to: at(2, 0) },
      '15ma',
    )
    score = toggleOctaveLine(
      score,
      UPPER,
      { from: at(2, 2), to: at(2, 4) },
      '8va',
    )
    score = toggleOctaveLine(
      score,
      LOWER,
      { from: at(0, 0), to: at(1, 2) },
      '8vb',
    )
    score = toggleOctaveLine(
      score,
      LOWER,
      { from: at(1, 2), to: at(2, 4) },
      '15mb',
    )
    sameAgain(score)
  })

  test('all four kinds on each staff of a piano come back as they were, each stopped in the measure of its last note', () => {
    const kinds = ['8va', '8vb', '15ma', '15mb'] as const
    // Twelve quarters a staff: each kind over three of them, the last up
    // to the end of the last measure.
    const lined = [UPPER, LOWER].reduce(
      (score, staff, hand) =>
        kinds.reduce((before, _, index) => {
          const kind = kinds[(index + hand) % kinds.length] ?? '8va'
          const from = at(Math.floor((3 * index) / 4), (3 * index) % 4)
          const end = 3 * index + 3
          const to = at(Math.floor((end - 1) / 4), ((end - 1) % 4) + 1)
          return toggleOctaveLine(before, staff, { from, to }, kind)
        }, score),
      piano,
    )
    assert.deepEqual(
      lined.parts[0]?.staves.map((staff) => staff.octaveLines?.length),
      [4, 4],
    )
    sameAgain(lined)
    const measures = exportMusicXml(lined).split('<measure ').slice(1)
    assert.deepEqual(
      measures.map((measure) => measure.match(/type="stop"/g)?.length),
      [2, 2, 4],
    )
  })

  test('a line on the one staff of a recorder, with a second voice under it', () => {
    const recorder = newScore({
      id: 'id',
      title: 'Lines',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    })
    let score = writeEvents(recorder, START, Array(8).fill(quarter)).score
    score = writeEvents(
      score,
      { ...START, voice: 1 },
      Array(4).fill(quarter),
    ).score
    sameAgain(
      toggleOctaveLine(score, UPPER, { from: at(0, 2), to: at(1, 1) }, '8va'),
    )
  })
})

test('every ornament survives export and import, with its accidental and its wavy line', () => {
  const ornaments = [
    { kind: 'trill', alter: -1, line: true },
    { kind: 'mordent', alter: 1 },
    { kind: 'invertedMordent' },
    { kind: 'turn', alter: 0 },
    { kind: 'invertedTurn' },
  ] as const
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const { score } = writeEvents(
    empty,
    START,
    ornaments.map((ornament) => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [{ step: 'D', alter: 0, octave: 4 }],
      ornament,
    })),
  )
  const again = importMusicXml(exportMusicXml(score), 'test')
  assert.deepEqual(again.report.items, [])
  const read = [0, 1].flatMap((measure) =>
    (
      staffMeasureAt(again.score, { ...FIRST, measure }).voices[0]?.events ?? []
    ).flatMap(({ ornament }) => ornament ?? []),
  )
  assert.deepEqual(read, ornaments)
})

test('the small notes before a note survive export and import, on a guitar with tablature too', () => {
  const grace = {
    pitches: [
      { step: 'B', alter: -1, octave: 3 } as const,
      { step: 'C', alter: 1, octave: 4 } as const,
    ],
    slashed: true,
    slurred: true,
  }
  const plain = { pitches: [{ step: 'F', alter: 0, octave: 4 } as const] }
  for (const instrument of ['piano', 'guitar'] as const) {
    const empty = newScore({
      id: 'test',
      title: 'Test',
      instrument,
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const shown = produce(empty, (draft) => {
      const [part] = draft.parts
      if (part && instrument === 'guitar') part.showTab = true
    })
    const { score } = writeEvents(shown, START, [
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'D', alter: 0, octave: 4 }],
        grace,
        slurStart: true,
      },
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'E', alter: 0, octave: 4 }],
        grace: plain,
        slurEnd: true,
      },
    ])
    const again = importMusicXml(exportMusicXml(score), 'test')
    assert.deepEqual(again.report.items, [])
    const events = staffMeasureAt(again.score, FIRST).voices[0]?.events ?? []
    assert.deepEqual(
      events.map((event) => [event.grace, event.slurStart, event.slurEnd]),
      [
        [grace, true, undefined],
        [plain, undefined, true],
      ],
    )
  }
})

test('an arpeggio, a tremolo, a tremolo between two notes, and a glissando survive export and import', () => {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const quarter = (marks: Partial<Event>): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [
      { step: 'D', alter: 0, octave: 4 },
      { step: 'F', alter: 0, octave: 4 },
    ],
    ...marks,
  })
  const { score } = writeEvents(empty, START, [
    quarter({ arpeggio: 'up' }),
    quarter({ arpeggio: 'down', tremolo: 3 }),
    quarter({ tremoloToNext: 2 }),
    quarter({}),
    quarter({ glissando: 'wavy' }),
    quarter({ glissando: 'straight' }),
    quarter({ tremolo: 1 }),
    quarter({}),
  ])
  const xml = exportMusicXml(score)
  const again = importMusicXml(xml, 'test')
  assert.deepEqual(again.report.items, [])
  assert.deepEqual(again.score.parts, score.parts)
  // The two notes of the tremolo are written as MuseScore writes them: each
  // with the length of both.
  assert.equal(xml.match(/<type>half<\/type>/g)?.length, 4)
  assert.equal(xml.match(/<tremolo type="stop">2<\/tremolo>/g)?.length, 1)
})

test('each length a tremolo between two notes may have is written as the length of both, and read back', () => {
  for (const [base, both] of [
    ['half', 'whole'],
    ['quarter', 'half'],
    ['eighth', 'quarter'],
  ] as const) {
    const empty = newScore({
      id: 'test',
      title: 'Test',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    })
    const note = (step: Step): Event => ({
      duration: { base, dots: 0 },
      notes: [{ step, alter: 0, octave: 5 }],
    })
    const { score } = writeEvents(empty, START, [
      { ...note('C'), tremoloToNext: 2 },
      note('E'),
    ])
    const xml = exportMusicXml(score)
    const types = [...xml.matchAll(/<type>(\w+)<\/type>/g)].map(
      ([, type]) => type,
    )
    assert.deepEqual(types.slice(0, 2), [both, both])
    assert.deepEqual(importMusicXml(xml, 'test').score.parts, score.parts)
  }
})

test('the dynamics past pp and ff, a staccatissimo, a breath mark, and a caesura survive export and import', () => {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const quarter = (marks: Partial<Event>): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'D', alter: 0, octave: 4 }],
    ...marks,
  })
  const { score } = writeEvents(empty, START, [
    quarter({ dynamic: 'ppp', articulations: ['staccatissimo'] }),
    quarter({ dynamic: 'fff', breakAfter: 'breath' }),
    quarter({ dynamic: 'fp', breakAfter: 'caesura' }),
    quarter({ dynamic: 'sf' }),
    quarter({ dynamic: 'sfz' }),
    quarter({ dynamic: 'fz' }),
    quarter({ dynamic: 'rfz' }),
    quarter({}),
  ])
  const again = importMusicXml(exportMusicXml(score), 'test')
  assert.deepEqual(again.report.items, [])
  assert.deepEqual(again.score.parts, score.parts)
})

test('words that spell a mark come back as the words they are, and the notes stay where they sound', () => {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 4,
  })
  const said = [
    ...['8va', 'f', 'loco', 'dolce'],
    ...['Ped.', '*', 'D.C. al Fine', 'Fine'],
    ...['rit.', 'Allegro', 'slow vibrato', 'cresc.'],
    ...['To Coda', 'D.S.', '15mb', 'sfz'],
  ]
  const { score } = writeEvents(
    empty,
    START,
    said.map((words, index) => ({
      duration: { base: 'quarter', dots: 0 },
      notes: [{ step: 'D', alter: 0, octave: 5 }],
      words,
      ...(index % 2 === 1 && { wordsBelow: true }),
    })),
  )
  const again = importMusicXml(exportMusicXml(score), 'test')
  assert.deepEqual(again.report.items, [])
  assert.deepEqual(again.score, score)
})

test('words over a note and under one, and a rehearsal mark, survive export and import', () => {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const quarter = (marks: Partial<Event>): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step: 'D', alter: 0, octave: 4 }],
    ...marks,
  })
  const { score } = writeEvents(empty, START, [
    quarter({ words: 'pizz.' }),
    quarter({ words: 'dolce', wordsBelow: true }),
    quarter({}),
    quarter({}),
  ])
  const marked = setMeasureMeta(score, 1, { rehearsal: 'B' })
  const again = importMusicXml(exportMusicXml(marked), 'test')
  assert.deepEqual(again.report.items, [])
  assert.deepEqual(again.score.parts, marked.parts)
  assert.deepEqual(
    again.score.measures.map(({ rehearsal }) => rehearsal),
    [undefined, 'B'],
  )
})

describe('the lines of a score survive export and import', () => {
  const score = newScore({
    id: 'id',
    title: 'Lines',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 6,
  })
  const startsAfterExport = (exported: Score) =>
    importMusicXml(exportMusicXml(exported), 'id').score.measures.map(
      ({ starts }) => starts,
    )

  test('with the lines and the pages it was printed on', () => {
    const lined = toggleLineStart(score, 2)
    const paged = {
      ...lined,
      measures: lined.measures.map((meta, index) =>
        index === 4 ? { ...meta, starts: 'page' as const } : meta,
      ),
    }
    const expected = [
      undefined,
      undefined,
      'line',
      undefined,
      'page',
      undefined,
    ]
    assert.deepEqual(startsAfterExport(paged), expected)
    // They are the page's, whatever is chosen for the screen.
    assert.deepEqual(startsAfterExport(setLineBreaks(paged, 'fit')), expected)
  })

  test('with a line after every so many measures where that is chosen', () => {
    assert.deepEqual(startsAfterExport(setLineBreaks(score, 4)), [
      undefined,
      undefined,
      undefined,
      undefined,
      'line',
      undefined,
    ])
  })
})

test('the text over and under the music is exported as credits, with the title and the composer that a program would else miss, and imported the same', () => {
  const above = 'Play it again in E♭ and in F.\n\nSlowly at first.'
  const over = setScoreText(guitarStudy(), 'above', above)
  const score = setScoreText(over, 'below', 'Then faster.')
  const xml = exportMusicXml(score)
  assert.deepEqual(
    [...xml.matchAll(/<credit-type>(.*?)<\/credit-type>/g)].map(
      ([, kind]) => kind,
    ),
    ['title'],
  )
  const back = importMusicXml(xml, 'back')
  assert.equal(back.score.textAbove, above)
  assert.equal(back.score.textBelow, 'Then faster.')
  assert.equal(back.score.title, 'Study in A minor')
  assert.ok(!exportMusicXml(guitarStudy()).includes('<credit'))
})

describe('slashes survive export and import', () => {
  const quarter = { base: 'quarter', dots: 0 } as const
  const eighth = { base: 'eighth', dots: 0 } as const
  const beat: Event = { duration: quarter, notes: [], slash: 'beat' }
  const inRhythm: Event = { duration: eighth, notes: [], slash: 'rhythm' }
  const strummed: Event[] = [
    { ...inRhythm, duration: { base: 'quarter', dots: 1 }, chordSymbol: 'G' },
    { ...inRhythm, slashTied: true, articulations: ['accent'] },
    { ...inRhythm, slashTied: true },
    inRhythm,
    { duration: quarter, notes: [] },
  ]
  const note: Event = {
    duration: quarter,
    notes: [{ step: 'E', alter: 0, octave: 4 }],
  }

  const empty = (instrument: Part['instrument']) =>
    newScore({
      id: 'id',
      title: 'Slashes',
      instrument,
      key: { fifths: 1, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    })

  test('on the beat and in a rhythm, beside notes', () => {
    const { score } = writeEvents(empty('piano'), START, [
      { ...beat, chordSymbol: 'C' },
      beat,
      note,
      note,
      ...strummed,
    ])
    const again = importMusicXml(exportMusicXml(score), score.id)
    assert.deepEqual(again.score, score)
    assert.deepEqual(again.report.items, [])
  })

  test('in one of two voices, on its own side of the staff', () => {
    const upper = writeEvents(empty('piano'), START, [note, note, note, note])
    const { score } = writeEvents(upper.score, { ...START, voice: 1 }, [
      beat,
      beat,
      beat,
      beat,
    ])
    const xml = exportMusicXml(score)
    assert.match(xml, /<except-voice>1<\/except-voice>/)
    assert.deepEqual(importMusicXml(xml, score.id).score, score)
  })

  test('on a guitar with tablature, which has nothing under them', () => {
    const { score } = writeEvents(empty('guitar'), START, strummed)
    const guitar = produce(score, (draft) => {
      const [part] = draft.parts
      if (part) part.showTab = true
    })
    const xml = exportMusicXml(guitar)
    assert.ok(!xml.includes('<fret>'))
    const again = importMusicXml(xml, score.id)
    assert.deepEqual(again.score.parts[0]?.staves, guitar.parts[0]?.staves)
    assert.deepEqual(again.report.items, [])
  })
})

test('a tie between slashes has both its ends in the file where the key and the clef change at the barline', () => {
  const quarter = { base: 'quarter', dots: 0 } as const
  const slash: Event = { duration: quarter, notes: [], slash: 'rhythm' }
  const empty = newScore({
    id: 'id',
    title: 'Slashes',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 1, beatType: 4 },
    measures: 3,
  })
  const { score } = writeEvents(empty, START, [
    { ...slash, slashTied: true },
    { ...slash, slashTied: true },
    slash,
  ])
  const changed = produce(score, (draft) => {
    const [, second, third] = draft.measures
    if (second) second.key = { fifths: -2, mode: 'major' }
    if (third) third.key = { fifths: -2, mode: 'major' }
    const last = draft.parts[0]?.staves[0]?.measures[2]
    if (last) last.clef = 'bass'
  })
  const xml = exportMusicXml(changed)
  assert.deepEqual(
    [...xml.matchAll(/<tie type="(\w+)"/g)].map(([, type]) => type),
    ['start', 'stop', 'start', 'stop'],
  )
  assert.deepEqual(importMusicXml(xml, changed.id).score, changed)
})

test('a slash is exported as a head of its kind on the middle line, in a stretch of slash notation that stops with its measure', () => {
  const half = { base: 'half', dots: 0 } as const
  const empty = newScore({
    id: 'id',
    title: 'Slashes',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const { score } = writeEvents(empty, START, [
    { duration: half, notes: [], slash: 'beat' },
    { duration: half, notes: [], slash: 'rhythm' },
  ])
  const compact = exportMusicXml(score).replace(/>\s+</g, '><')
  const style = (slash: string) =>
    `<attributes><measure-style number="1">${slash}</measure-style></attributes>`
  const head = (stem: string) =>
    '<note><pitch><step>B</step><octave>4</octave></pitch>' +
    `<duration>13440</duration><voice>1</voice><type>half</type>${stem}` +
    '<notehead>slash</notehead><staff>1</staff></note>'
  const upper = compact.slice(
    compact.indexOf(style('<slash type="start" use-stems="no"/>')),
    compact.indexOf('<backup>'),
  )
  assert.equal(
    upper,
    style('<slash type="start" use-stems="no"/>') +
      head('<stem>none</stem>') +
      style('<slash type="start" use-stems="yes"/>') +
      head('') +
      style('<slash type="stop"/>'),
  )
})
