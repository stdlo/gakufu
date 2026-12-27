// Importing what the fixtures don't cover, from small documents written
// for each test.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  eventAt,
  exportMusicXml,
  importMusicXml,
  staffMeasureAt,
  type Score,
} from '../src/index.ts'

const PLAIN_ATTRIBUTES =
  '<attributes><divisions>4</divisions>' +
  '<key><fifths>0</fifths></key>' +
  '<time><beats>4</beats><beat-type>4</beat-type></time>' +
  '<clef><sign>G</sign><line>2</line></clef></attributes>'

// A document with one part. `measures` is what is inside each measure.
function document(partName: string, ...measures: string[]): string {
  const written = measures.map(
    (inside, index) => `<measure number="${index + 1}">${inside}</measure>`,
  )
  return (
    '<score-partwise version="4.0"><part-list><score-part id="P1">' +
    `<part-name>${partName}</part-name></score-part></part-list>` +
    `<part id="P1">${written.join('')}</part></score-partwise>`
  )
}

// A quarter note, with more of its elements after its type.
function quarter(step: string, after = '', voice = '1'): string {
  return (
    `<note><pitch><step>${step}</step><octave>4</octave></pitch>` +
    `<duration>4</duration><voice>${voice}</voice>` +
    `<type>quarter</type>${after}</note>`
  )
}

function voicesAt(score: Score, measure: number, staff = 0) {
  return staffMeasureAt(score, { part: 0, staff, measure }).voices.map(
    (voice) =>
      voice.events.map((event) =>
        event.notes.length === 0
          ? `rest ${event.duration.base}`
          : event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
      ),
  )
}

const FOUR_NOTES = ['C', 'D', 'E', 'F'].map((step) => quarter(step)).join('')

describe('importing a guitar part', () => {
  const fretted = quarter(
    'E',
    '<notations><technical><string>1</string><fret>0</fret></technical>' +
      '</notations>',
  )

  test('sounds an octave below a plain treble clef', () => {
    const { score } = importMusicXml(
      document('Guitar', PLAIN_ATTRIBUTES + FOUR_NOTES),
      'id',
    )
    assert.equal(score.parts[0]?.instrument, 'guitar')
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8vb')
    assert.deepEqual(voicesAt(score, 0), [['C3', 'D3', 'E3', 'F3']])
  })

  test('is moved down once when the file says it transposes', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '</attributes>',
      '<transpose><chromatic>0</chromatic><octave-change>-1</octave-change>' +
        '</transpose></attributes>',
    )
    const { score } = importMusicXml(
      document('Guitar', attributes + FOUR_NOTES),
      'id',
    )
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8vb')
    assert.deepEqual(voicesAt(score, 0), [['C3', 'D3', 'E3', 'F3']])
  })

  test('keeps strings, frets, tuning, and capo through export', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '</attributes>',
      '<staff-details>' +
        ['D2', 'A2', 'D3', 'G3', 'B3', 'E4']
          .map(
            (name, index) =>
              `<staff-tuning line="${index + 1}">` +
              `<tuning-step>${name[0]}</tuning-step>` +
              `<tuning-octave>${name[1]}</tuning-octave></staff-tuning>`,
          )
          .join('') +
        '<capo>2</capo></staff-details></attributes>',
    )
    const { score } = importMusicXml(
      document('Track 1', attributes + fretted),
      'id',
    )
    assert.deepEqual(score.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
    assert.equal(score.parts[0]?.capo, 2)
    const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
    assert.deepEqual(eventAt(score, first).notes, [
      { step: 'E', alter: 0, octave: 3, string: 1, fret: 0 },
    ])
    assert.deepEqual(importMusicXml(exportMusicXml(score), 'id').score, score)
  })

  test('leaves out a tablature staff that doubles the notes', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '</attributes>',
      '<staves>2</staves><clef number="2"><sign>TAB</sign><line>5</line>' +
        '</clef></attributes>',
    )
    const onTab = '<staff>2</staff>'
    const { score, report } = importMusicXml(
      document(
        'Guitar',
        attributes +
          quarter('C') +
          '<backup><duration>4</duration></backup>' +
          quarter('C', onTab, '5'),
      ),
      'id',
    )
    assert.equal(score.parts[0]?.staves.length, 1)
    assert.deepEqual(voicesAt(score, 0), [['C3']])
    assert.deepEqual(report.items, [
      {
        what: 'Tablature staves',
        outcome: 'dropped',
        count: 1,
        firstMeasure: 0,
      },
    ])
  })

  test('reads a part that is only tablature as notation', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '<sign>G</sign><line>2</line>',
      '<sign>TAB</sign><line>5</line>',
    )
    const { score } = importMusicXml(
      document('Guitar', attributes + fretted),
      'id',
    )
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8vb')
    assert.deepEqual(voicesAt(score, 0), [['E4']])
  })
})

test('a transposing part is imported as it sounds, key and chords too', () => {
  const attributes = PLAIN_ATTRIBUTES.replace(
    '</attributes>',
    '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>' +
      '</attributes>',
  )
  const { score } = importMusicXml(
    document(
      'Clarinet in Bb',
      attributes +
        '<harmony><root><root-step>D</root-step></root>' +
        '<kind>minor-seventh</kind></harmony>' +
        quarter('C'),
    ),
    'id',
  )
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  const event = eventAt(score, first)
  assert.deepEqual(event.notes, [{ step: 'B', alter: -1, octave: 3 }])
  assert.equal(event.chordSymbol, 'Cm7')
  assert.deepEqual(score.measures[0]?.key, { fifths: -2, mode: 'major' })
})

test('a tuplet the model cannot count becomes plain notes', () => {
  const eleventh = quarter(
    'C',
    '<time-modification><actual-notes>11</actual-notes>' +
      '<normal-notes>8</normal-notes></time-modification>',
  )
  const { score, report } = importMusicXml(
    document('Recorder', PLAIN_ATTRIBUTES + eleventh.repeat(2)),
    'id',
  )
  const { voices } = staffMeasureAt(score, { part: 0, staff: 0, measure: 0 })
  assert.deepEqual(
    voices[0]?.events.map((event) => event.duration),
    [
      { base: 'quarter', dots: 0 },
      { base: 'quarter', dots: 0 },
    ],
  )
  assert.deepEqual(report.items, [
    {
      what: 'Notes in 11:8 tuplets, now plain notes',
      outcome: 'changed',
      count: 2,
      firstMeasure: 0,
    },
  ])
})

test('the first two voices of a staff are kept, whatever their numbers', () => {
  const back = '<backup><duration>4</duration></backup>'
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter('G', '', '3') +
        back +
        quarter('E', '', '1') +
        back +
        quarter('C', '', '7'),
    ),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [['G4'], ['E4']])
  assert.deepEqual(report.items, [
    {
      what: 'Notes in a third or later voice of a staff',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('time a voice leaves empty becomes rests', () => {
  const { score } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        FOUR_NOTES +
        '<backup><duration>16</duration></backup>' +
        '<forward><duration>4</duration></forward>' +
        quarter('A', '', '2'),
    ),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [
    ['C4', 'D4', 'E4', 'F4'],
    ['rest quarter', 'A4', 'rest half'],
  ])
})

const BASS_CLEF =
  '<attributes><clef><sign>F</sign><line>4</line></clef></attributes>'

function clefsOf(score: Score) {
  return score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef)
}

test('a clef change among the notes waits for the next measure', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES + quarter('C') + BASS_CLEF + quarter('D'),
      FOUR_NOTES,
    ),
    'id',
  )
  assert.deepEqual(clefsOf(score), ['treble', 'bass'])
  assert.deepEqual(report.items, [
    {
      what: 'Clef changes inside a measure',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('a clef change at the barline loses nothing', () => {
  const { score, report } = importMusicXml(
    document('Recorder', PLAIN_ATTRIBUTES + FOUR_NOTES + BASS_CLEF, FOUR_NOTES),
    'id',
  )
  assert.deepEqual(clefsOf(score), ['treble', 'bass'])
  assert.deepEqual(report.items, [])
})

test('a slur up from a lower staff takes no other slur with it', () => {
  const slur = (type: string, staff: number) =>
    `<staff>${staff}</staff><notations><slur type="${type}" number="1"/>` +
    '</notations>'
  const attributes = PLAIN_ATTRIBUTES.replace(
    '</attributes>',
    '<staves>2</staves></attributes>',
  )
  const { score, report } = importMusicXml(
    document(
      'Piano',
      attributes +
        quarter('C') +
        quarter('D', slur('stop', 1)) +
        '<backup><duration>8</duration></backup>' +
        quarter('E', slur('start', 2), '5'),
      quarter('F', slur('start', 1)) + quarter('G', slur('stop', 1)),
    ),
    'id',
  )
  const { voices } = staffMeasureAt(score, { part: 0, staff: 0, measure: 1 })
  assert.equal(voices[0]?.events[0]?.slurStart, true)
  assert.equal(voices[0]?.events[1]?.slurEnd, true)
  assert.deepEqual(
    report.items.filter((item) => item.what.startsWith('Slurs')),
    [
      {
        what: 'Slurs that overlap another, cross voices, or miss an end',
        outcome: 'dropped',
        count: 1,
        firstMeasure: 0,
      },
    ],
  )
})

test('an element nobody knows is reported, and the notes are kept', () => {
  const { score, report } = importMusicXml(
    document('Recorder', `${PLAIN_ATTRIBUTES}<sparkle/>${FOUR_NOTES}`),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [['C4', 'D4', 'E4', 'F4']])
  assert.deepEqual(report.items, [
    {
      what: 'MusicXML "sparkle" elements',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

describe('a file that is no usable score is refused', () => {
  for (const [name, xml, message] of [
    [
      'arranged by measure',
      '<score-timewise/>',
      'This MusicXML file is arranged by measure (score-timewise). Only ' +
        'files arranged by part (score-partwise) can be imported',
    ],
    ['other XML', '<html/>', 'The file is not a MusicXML score'],
    ['broken XML', '<score-partwise>', 'The file is not well-formed XML'],
    ['no measures', '<score-partwise/>', 'The MusicXML file has no measures'],
  ] as const) {
    test(name, () => {
      assert.throws(() => importMusicXml(xml, 'id'), {
        name: 'MusicXmlError',
        message,
      })
    })
  }
})
