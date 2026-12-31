// Importing what the fixtures don't cover, from small documents written
// for each test.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  clefOf,
  eventAt,
  exportMusicXml,
  importMusicXml,
  measuresWithLostNotes,
  performScore,
  scoreFromFile,
  scoreToFile,
  staffMeasureAt,
  unevenMeasures,
  voiceAt,
  type Score,
} from '../src/index.ts'

const FIRST = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }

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

describe('importing a recorder part', () => {
  test('written an octave below its sound goes on the octave clef', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '</attributes>',
      '<transpose><chromatic>0</chromatic><octave-change>1</octave-change>' +
        '</transpose></attributes>',
    )
    const { score } = importMusicXml(
      document('Soprano Recorder', attributes + FOUR_NOTES),
      'id',
    )
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8va')
    assert.deepEqual(voicesAt(score, 0), [['C5', 'D5', 'E5', 'F5']])
  })

  test('under a C clef still sits an octave below its sound', () => {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '<clef><sign>G</sign><line>2</line></clef></attributes>',
      '<clef><sign>C</sign><line>1</line></clef>' +
        '<transpose><chromatic>0</chromatic><octave-change>1</octave-change>' +
        '</transpose></attributes>',
    )
    const { score } = importMusicXml(
      document('Soprano Recorder', attributes + FOUR_NOTES),
      'id',
    )
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble8va')
    assert.deepEqual(voicesAt(score, 0), [['C5', 'D5', 'E5', 'F5']])
  })

  test('under a plain treble clef is kept as written', () => {
    const { score } = importMusicXml(
      document('Soprano Recorder', PLAIN_ATTRIBUTES + FOUR_NOTES),
      'id',
    )
    assert.equal(score.parts[0]?.staves[0]?.measures[0]?.clef, 'treble')
    assert.deepEqual(voicesAt(score, 0), [['C4', 'D4', 'E4', 'F4']])
  })
})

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
    assert.deepEqual(eventAt(score, FIRST).notes, [
      { step: 'E', alter: 0, octave: 3, string: 1, fret: 0 },
    ])
    assert.deepEqual(importMusicXml(exportMusicXml(score), 'id').score, score)
  })

  // A quarter note C on the staff, and what the tablature staff has.
  function withTablature(onTab: string): string {
    const attributes = PLAIN_ATTRIBUTES.replace(
      '</attributes>',
      '<staves>2</staves><clef number="2"><sign>TAB</sign><line>5</line>' +
        '</clef></attributes>',
    )
    return document(
      'Guitar',
      attributes +
        quarter('C') +
        '<backup><duration>4</duration></backup>' +
        onTab,
    )
  }

  function onTab(step: string, string: number, fret: number): string {
    return quarter(
      step,
      '<staff>2</staff><notations><technical>' +
        `<string>${string}</string><fret>${fret}</fret>` +
        '</technical></notations>',
      '5',
    )
  }

  test('shows tablature for a tablature staff, its notes read once', () => {
    const { score, report } = importMusicXml(
      withTablature(onTab('C', 5, 3)),
      'id',
    )
    assert.equal(score.parts[0]?.staves.length, 1)
    assert.equal(score.parts[0]?.showTab, true)
    assert.deepEqual(eventAt(score, FIRST).notes, [
      { step: 'C', alter: 0, octave: 3 },
    ])
    assert.deepEqual(report.items, [])
  })

  test('takes a place on the neck from the tablature staff', () => {
    const { score } = importMusicXml(withTablature(onTab('C', 6, 8)), 'id')
    assert.deepEqual(eventAt(score, FIRST).notes, [
      { step: 'C', alter: 0, octave: 3, string: 6, fret: 8 },
    ])
  })

  test('reports tablature the staff above does not have', () => {
    const { report } = importMusicXml(withTablature(onTab('D', 4, 0)), 'id')
    assert.deepEqual(report.items, [
      {
        what: 'Tablature that is not on the staff above it',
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

describe('importing a part with one staff', () => {
  const inBass = PLAIN_ATTRIBUTES.replace(
    '<sign>G</sign><line>2</line>',
    '<sign>F</sign><line>4</line>',
  )
  // A document whose part says `more` about its instrument than its name.
  const importPart = (name: string, more = '', attributes = PLAIN_ATTRIBUTES) =>
    importMusicXml(
      document(name, attributes + FOUR_NOTES).replace(
        '</part-name>',
        `</part-name>${more}`,
      ),
      'id',
    )
  const sound = (id: string) =>
    '<score-instrument id="I1"><instrument-name/>' +
    `<instrument-sound>${id}</instrument-sound></score-instrument>`
  const program = (number: number) =>
    `<midi-instrument id="I1"><midi-program>${number}</midi-program></midi-instrument>`
  const instrumentOf = ({ score }: { score: Score }) =>
    score.parts[0]?.instrument

  test('a piano has the one staff its page has, in its own clef', () => {
    const { score, report } = importPart('Piano')
    assert.equal(instrumentOf({ score }), 'piano')
    assert.deepEqual(voicesAt(score, 0), [['C4', 'D4', 'E4', 'F4']])
    assert.deepEqual(report.items, [])
    for (const [imported, clef] of [
      [score, 'treble'],
      [importPart('Piano', '', inBass).score, 'bass'],
    ] as const) {
      assert.deepEqual(
        imported.parts[0]?.staves.map(({ measures }) => measures[0]?.clef),
        [clef],
      )
      const exported = exportMusicXml(imported)
      assert.deepEqual(importMusicXml(exported, 'id').score, imported)
    }
  })

  test('a part with no name, or the one a page’s reader gives any single staff, is a piano’s where it has a chord, and else a recorder’s', () => {
    const chord =
      quarter('C') + quarter('E').replace('<note>', '<note><chord/>')
    const finger = quarter(
      'C',
      '<notations><technical><fingering>5</fingering></technical></notations>',
    )
    const sung = '<lyric><syllabic>single</syllabic><text>la</text></lyric>'
    const partOf = (name: string, notes: string) =>
      instrumentOf(
        importMusicXml(document(name, PLAIN_ATTRIBUTES + notes), 'id'),
      )
    assert.equal(partOf('Voice', chord), 'piano')
    assert.equal(partOf('', chord), 'piano')
    assert.equal(partOf('Voice', chord + quarter('C', sung)), 'piano')
    assert.equal(partOf('Voice', finger), 'recorder')
    assert.equal(partOf('', finger), 'recorder')
    assert.equal(partOf('Voice', FOUR_NOTES), 'recorder')
    assert.equal(partOf('Violin', chord), 'recorder')
  })

  test("a piano's fingers are kept, on the side of the hand its clef is for", () => {
    const note = quarter(
      'C',
      '<notations><technical><fingering placement="below">4</fingering>' +
        '</technical></notations>',
    )
    const fingered = (attributes: string) => {
      const xml = document('Piano', attributes + note)
      return eventAt(importMusicXml(xml, 'id').score, FIRST).notes
    }
    assert.deepEqual(fingered(PLAIN_ATTRIBUTES), [
      { step: 'C', alter: 0, octave: 4, finger: 4, fingerSide: 'below' },
    ])
    assert.deepEqual(fingered(inBass), [
      { step: 'C', alter: 0, octave: 4, finger: 4 },
    ])
  })

  test('a keyboard is known by its name or its sound, and a part with no name by its MIDI program', () => {
    for (const name of [
      'Harpsichord',
      'Pno.',
      'Orgue',
      'Piano/Voice',
      'Vocal + Piano',
    ]) {
      assert.equal(instrumentOf(importPart(name)), 'piano', name)
    }
    assert.equal(
      instrumentOf(importPart('Study', sound('keyboard.organ'))),
      'piano',
    )
    assert.equal(instrumentOf(importPart('', program(1))), 'piano')
  })

  test('a part named for anything else is a recorder part, whatever its program', () => {
    for (const name of [
      'Bass',
      'Choir',
      'Harp',
      'Fl.',
      'Vln.',
      'Melody',
      'Flügelhorn',
    ]) {
      assert.equal(instrumentOf(importPart(name, program(1))), 'recorder', name)
    }
  })

  test('a bass clef that comes later does not make a left hand', () => {
    const clef =
      '<attributes><clef><sign>F</sign><line>4</line></clef></attributes>'
    const plain = PLAIN_ATTRIBUTES.replace(/<clef>.*<\/clef>/, '')
    assert.notEqual(plain, PLAIN_ATTRIBUTES)
    const { score } = importMusicXml(
      document('Piano', plain + FOUR_NOTES, clef + FOUR_NOTES),
      'id',
    )
    assert.deepEqual(voicesAt(score, 0, 0), [['C4', 'D4', 'E4', 'F4']])
    assert.deepEqual(
      score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef),
      ['treble', 'bass'],
    )
  })

  test('a wind or a voice is a recorder part, though its program is a piano’s', () => {
    assert.equal(instrumentOf(importPart('Recorder', program(1))), 'recorder')
    assert.equal(instrumentOf(importPart('Voice', program(1))), 'recorder')
    assert.equal(
      instrumentOf(importPart('Study', sound('wind.flutes') + program(1))),
      'recorder',
    )
  })

  test('drums are no piano, and a part that says nothing is a recorder part', () => {
    const drums = PLAIN_ATTRIBUTES.replace('>G<', '>percussion<')
    assert.equal(instrumentOf(importPart('Kit', program(1), drums)), 'recorder')
    assert.equal(instrumentOf(importPart('Study')), 'recorder')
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
  const event = eventAt(score, FIRST)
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
      measures: [0],
    },
  ])
  assert.deepEqual(measuresWithLostNotes(report), [0])
})

test('time the first voice leaves empty becomes rests', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter('C') +
        '<forward><duration>4</duration></forward>' +
        quarter('E') +
        quarter('F'),
    ),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [['C4', 'rest quarter', 'E4', 'F4']])
  assert.deepEqual(report.items, [
    {
      what: 'Empty time in a voice, now rests',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('time the upper of two voices leaves empty becomes rests, and it is the first', () => {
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
    ['rest quarter', 'A4', 'rest half'],
    ['C4', 'D4', 'E4', 'F4'],
  ])
})

test('time a second voice leaves empty is not printed, and the voice ends with its last note', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        FOUR_NOTES +
        '<backup><duration>16</duration></backup>' +
        '<forward><duration>4</duration></forward>' +
        quarter('A', '<stem>down</stem>', '2'),
    ),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [
    ['C4', 'D4', 'E4', 'F4'],
    ['rest quarter', 'A4'],
  ])
  assert.deepEqual(
    staffMeasureAt(score, {
      part: 0,
      staff: 0,
      measure: 0,
    }).voices[1]?.events.map((event) => event.hidden === true),
    [true, false],
  )
  assert.deepEqual(report.items, [])
})

describe('the voices of a staff', () => {
  const back = (quarters: number) =>
    `<backup><duration>${quarters * 4}</duration></backup>`
  const forward = (quarters: number) =>
    `<forward><duration>${quarters * 4}</duration></forward>`
  const rests = (voice: string, type: string, duration: number, shown = '') =>
    `<note${shown}><rest/><duration>${duration}</duration>` +
    `<voice>${voice}</voice><type>${type}</type></note>`
  const notes = (steps: string, voice: string, stem = '') =>
    [...steps].map((step) => quarter(step, stem, voice)).join('')
  const UP = '<stem>up</stem>'
  const DOWN = '<stem>down</stem>'
  const imported = (...measures: string[]) => {
    const [first = '', ...others] = measures
    const { score, report } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + first, ...others),
      'id',
    )
    return {
      voices: score.measures.map((_, measure) => voicesAt(score, measure)),
      tidied: report.items.filter(({ outcome }) => outcome === 'tidied'),
    }
  }

  test('a stray rest beside the notes is no voice, and the notes are the first', () => {
    const { voices, tidied } = imported(
      rests('1', 'eighth', 2) + back(0.5) + notes('CDEF', '2', UP),
      notes('GABC', '1', UP),
    )
    assert.deepEqual(voices, [
      [['C4', 'D4', 'E4', 'F4']],
      [['G4', 'A4', 'B4', 'C4']],
    ])
    assert.deepEqual(tidied, [
      {
        what: 'Rests of a voice with no notes, taken off',
        outcome: 'tidied',
        count: 1,
        firstMeasure: 0,
        measures: [0],
      },
    ])
  })

  test('a whole rest beside the notes is taken off', () => {
    const { voices } = imported(
      rests('1', 'whole', 16) + back(4) + notes('CDEF', '2'),
    )
    assert.deepEqual(voices, [[['C4', 'D4', 'E4', 'F4']]])
  })

  test('two voices that both rest are one', () => {
    const { voices } = imported(
      rests('1', 'whole', 16) + back(4) + rests('2', 'whole', 16),
    )
    assert.deepEqual(voices, [[['rest whole']]])
  })

  test('a voice of rests is kept with the fermata that one of them has', () => {
    const hold = '<notations><fermata/></notations>'
    const resting = (voice: string) =>
      rests(voice, 'whole', 16).replace('</note>', `${hold}</note>`)
    const fermatas = (measure: string) => {
      const { score, report } = importMusicXml(
        document('Recorder', PLAIN_ATTRIBUTES + measure),
        'id',
      )
      const { voices } = staffMeasureAt(score, {
        part: 0,
        staff: 0,
        measure: 0,
      })
      return {
        held: voices.map(({ events }) => events.some((one) => one.fermata)),
        items: report.items.map(({ what }) => what),
      }
    }
    assert.deepEqual(
      fermatas(notes('CDEF', '1', DOWN) + back(4) + resting('2')),
      { held: [false, true], items: [] },
    )
    assert.deepEqual(fermatas(resting('1') + back(4) + notes('CDEF', '2')), {
      held: [true, false],
      items: [],
    })
    assert.deepEqual(
      fermatas(rests('1', 'whole', 16) + back(4) + resting('2')),
      { held: [true], items: ['Rests of a voice with no notes, taken off'] },
    )
    assert.deepEqual(
      fermatas(
        ['1', '2'].map((voice) => notes('CDEF', voice) + back(4)).join('') +
          resting('3'),
      ),
      {
        held: [false, false],
        items: ['Marks on the rests of a third or later voice'],
      },
    )
  })

  test('a rest that the file hides is not printed in a second voice, and is in the first', () => {
    const hides = (voice: string) =>
      rests(voice, 'quarter', 4, ' print-object="no"')
    const shown = (measure: string) => {
      const { score } = importMusicXml(
        document('Recorder', PLAIN_ATTRIBUTES + measure),
        'id',
      )
      return staffMeasureAt(score, {
        part: 0,
        staff: 0,
        measure: 0,
      }).voices.map(({ events }) =>
        events
          .map(({ notes: [note], hidden }) =>
            hidden ? '(rest)' : (note?.step ?? 'rest'),
          )
          .join(' '),
      )
    }
    assert.deepEqual(
      shown(
        notes('CDEF', '1', UP) +
          back(4) +
          hides('2') +
          notes('G', '2', DOWN) +
          hides('2') +
          hides('2'),
      ),
      ['C D E F', '(rest) G'],
    )
    assert.deepEqual(shown(notes('C', '1') + hides('1') + notes('EF', '1')), [
      'C rest E F',
    ])
  })

  test('rests that the file hides are no voice, and nothing is said of them', () => {
    const hidden = rests('2', 'half', 8, ' print-object="no"')
    const { voices, tidied } = imported(
      notes('CDEF', '1', UP) + back(4) + hidden + hidden,
    )
    assert.deepEqual(voices, [[['C4', 'D4', 'E4', 'F4']]])
    assert.deepEqual(tidied, [])
  })

  test('voices that take turns are one, with rests in the time between', () => {
    const { voices, tidied } = imported(
      notes('CDEF', '1'),
      forward(3) + notes('G', '1') + back(3) + notes('E', '5'),
    )
    assert.deepEqual(voices[1], [['rest quarter', 'E4', 'rest quarter', 'G4']])
    assert.deepEqual(
      tidied.map(({ what, measures }) => [what, measures]),
      [['Voices that take turns, now one voice', [1]]],
    )
  })

  test('voices that take turns with their rests printed are two', () => {
    const { voices, tidied } = imported(
      notes('GA', '1', UP) +
        rests('1', 'half', 8) +
        back(4) +
        rests('2', 'half', 8) +
        notes('DC', '2', DOWN),
    )
    assert.deepEqual(voices, [
      [
        ['G4', 'A4', 'rest half'],
        ['rest half', 'D4', 'C4'],
      ],
    ])
    assert.deepEqual(tidied, [])
  })

  test('the voice with its stems up is the first, whatever the numbers and the pitches', () => {
    const { voices, tidied } = imported(
      notes('AAAA', '1', DOWN) + back(4) + notes('GGGG', '2', UP),
    )
    assert.deepEqual(voices, [
      [
        ['G4', 'G4', 'G4', 'G4'],
        ['A4', 'A4', 'A4', 'A4'],
      ],
    ])
    assert.deepEqual(
      tidied.map(({ what, measures }) => [what, measures]),
      [['Voices whose lower one came first, changed round', [0]]],
    )
  })

  test('with no stems the voice that is higher throughout is the first', () => {
    const { voices } = imported(
      notes('CCCC', '1') + back(4) + notes('BBBB', '2'),
      notes('EEEE', '1') + back(4) + notes('DFFF', '2'),
    )
    assert.deepEqual(
      voices.map(([first]) => first?.[0]),
      ['B4', 'E4'],
    )
  })

  test('a mark in a voice that joined another is on its note', () => {
    const accent =
      '<notations><articulations><accent/></articulations></notations>'
    const { score } = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          forward(1) +
          notes('G', '1') +
          back(2) +
          '<direction><direction-type><dynamics><mf/></dynamics>' +
          '</direction-type><voice>5</voice></direction>' +
          quarter('E', accent, '5'),
      ),
      'id',
    )
    const { voices } = staffMeasureAt(score, {
      part: 0,
      staff: 0,
      measure: 0,
    })
    assert.equal(voices.length, 1)
    assert.equal(voices[0]?.events[0]?.dynamic, 'mf')
    assert.deepEqual(voices[0]?.events[0]?.articulations, ['accent'])
  })
})

const BASS_CLEF =
  '<attributes><clef><sign>F</sign><line>4</line></clef></attributes>'

function clefsOf(score: Score) {
  return score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef)
}

test('a clef change among the notes is kept where it stands', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES + quarter('C') + BASS_CLEF + quarter('D'),
      FOUR_NOTES,
    ),
    'id',
  )
  assert.deepEqual(score.parts[0]?.staves[0]?.measures[0]?.clefChanges, [
    { at: 6720, clef: 'bass' },
  ])
  assert.deepEqual(clefsOf(score), ['treble', 'bass'])
  assert.deepEqual(report.items, [
    {
      what: 'A short first measure, read as a pickup',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('a clef change among the notes of a lower voice reaches the upper one', () => {
  const { score } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        FOUR_NOTES +
        '<backup><duration>16</duration></backup>' +
        quarter('C', '', '2') +
        quarter('D', '', '2') +
        BASS_CLEF +
        quarter('E', '', '2') +
        quarter('F', '', '2'),
    ),
    'id',
  )
  const measure = staffMeasureAt(score, { part: 0, staff: 0, measure: 0 })
  assert.deepEqual(measure.clefChanges, [{ at: 13440, clef: 'bass' }])
  assert.equal(
    clefOf(score, { part: 0, staff: 0, measure: 0, voice: 0, event: 1 }),
    'treble',
  )
  assert.equal(
    clefOf(score, { part: 0, staff: 0, measure: 0, voice: 0, event: 2 }),
    'bass',
  )
})

describe('a first measure shorter than its time signature', () => {
  const TWO_STAVES = PLAIN_ATTRIBUTES.replace(
    '</attributes>',
    '<staves>2</staves></attributes>',
  )
  const low = (notes: string) =>
    `<backup><duration>4</duration></backup>${notes}`
  const pickupIn = (...measures: string[]) => {
    const { score, report } = importMusicXml(
      document('Piano', ...measures),
      'id',
    )
    return {
      isPickup: score.measures[0]?.pickup ?? false,
      voices: voicesAt(score, 0),
      uneven: unevenMeasures(score),
      said: report.items.map(({ what }) => what),
    }
  }

  test('is read as a pickup where its staves stop together, and the report says so', () => {
    assert.deepEqual(
      pickupIn(
        TWO_STAVES +
          quarter('G', '<staff>1</staff>') +
          low(quarter('C', '<staff>2</staff>', '5')),
        FOUR_NOTES,
      ),
      {
        isPickup: true,
        voices: [['G4']],
        uneven: [],
        said: ['A short first measure, read as a pickup'],
      },
    )
  })

  test('is left as a mistake where its staves stop at different places', () => {
    const { isPickup, uneven } = pickupIn(
      TWO_STAVES +
        quarter('G', '<staff>1</staff>') +
        quarter('A', '<staff>1</staff>') +
        '<backup><duration>8</duration></backup>' +
        quarter('C', '<staff>2</staff>', '5'),
      FOUR_NOTES,
    )
    assert.deepEqual({ isPickup, uneven }, { isPickup: false, uneven: [0] })
  })

  test('is left as a mistake where a second voice goes on past the first', () => {
    const { isPickup, uneven } = pickupIn(
      PLAIN_ATTRIBUTES +
        quarter('G') +
        low(quarter('C', '', '2')) +
        quarter('D', '', '2'),
      FOUR_NOTES,
    )
    assert.deepEqual({ isPickup, uneven }, { isPickup: false, uneven: [0] })
  })

  test('is no pickup where it is the only measure, or has no note', () => {
    const rest =
      '<note><rest/><duration>4</duration><type>quarter</type></note>'
    assert.equal(pickupIn(PLAIN_ATTRIBUTES + quarter('G')).isPickup, false)
    assert.equal(pickupIn(PLAIN_ATTRIBUTES + rest, FOUR_NOTES).isPickup, false)
  })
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
      what: 'MusicXML “sparkle” elements',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('a note with no length and no type is reported', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      `${PLAIN_ATTRIBUTES}<note><pitch><step>C</step><octave>4</octave>` +
        `</pitch></note>${quarter('D')}`,
    ),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [['C4', 'D4']])
  assert.deepEqual(report.items, [
    {
      what: 'Notes and rests with no length, or too short to write, now 64ths',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('verses and letters past what a file can hold are left out and reported, and the score’s own file opens again', () => {
  const lyrics = [
    `<lyric number="1"><text>${'a'.repeat(1001)}</text></lyric>`,
    '<lyric number="20"><text>last</text></lyric>',
    '<lyric number="21"><text>over</text></lyric>',
  ]
  const { score, report } = importMusicXml(
    document('Recorder', PLAIN_ATTRIBUTES + quarter('C', lyrics.join(''))),
    'id',
  )
  const said = report.items.map(({ outcome, what }) => `${outcome}: ${what}`)
  assert.ok(said.includes('dropped: Verses past 20'))
  assert.ok(said.includes('dropped: Letters of a syllable past 1000'))
  const opened = scoreFromFile(scoreToFile(score), 'again')
  assert.deepEqual(eventAt(opened, FIRST).lyrics, [
    { verse: 1, text: 'a'.repeat(1000) },
    { verse: 20, text: 'last' },
  ])
})

test('a syllable the file holds is held over the notes up to the end of its line, or up to the verse’s next syllable where the file gives no end, with no slur', () => {
  const sung = (text: string, extend: string) =>
    `<lyric number="1"><text>${text}</text>${extend}</lyric>`
  const end = '<lyric number="1"><extend type="stop"/></lyric>'
  const measures = [
    quarter('C', sung('oh', '<extend type="start"/>')) +
      quarter('D') +
      quarter('E', end) +
      quarter('F'),
    quarter('C', sung('my', '<extend/>')) +
      quarter('D') +
      quarter('E', sung('love', '<extend/>')) +
      quarter('F'),
    quarter('C') +
      '<note><rest/><duration>4</duration><voice>1</voice>' +
      '<type>quarter</type></note>' +
      quarter('E') +
      quarter('F'),
  ]
  const [first, ...others] = measures
  const { score, report } = importMusicXml(
    document('Recorder', PLAIN_ATTRIBUTES + first, ...others),
    'id',
  )
  const lyricsAt = (measure: number, event: number) =>
    eventAt(score, { ...FIRST, measure, event }).lyrics
  assert.deepEqual(lyricsAt(0, 0), [{ verse: 1, text: 'oh', heldOver: 2 }])
  assert.deepEqual(lyricsAt(1, 0), [{ verse: 1, text: 'my', heldOver: 1 }])
  // A rest ends a line whose end the file does not give.
  assert.deepEqual(lyricsAt(1, 2), [{ verse: 1, text: 'love', heldOver: 2 }])
  assert.deepEqual(report.items, [])
  assert.equal(eventAt(score, FIRST).slurStart, undefined)
})

describe('a repeat with a number of times', () => {
  const FIRST_AND_SECOND =
    '<barline location="left"><ending number="1,2" type="start"/></barline>'
  const back = (times: number, ending = '') =>
    `<barline location="right">${ending}` +
    `<repeat direction="backward" times="${times}"/></barline>`
  const stop = '<ending number="1,2" type="stop"/>'
  const THIRD =
    '<barline location="left"><ending number="3" type="start"/></barline>'

  test('loses nothing when its endings give it that many', () => {
    const { score, report } = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + FOUR_NOTES,
        FIRST_AND_SECOND + FOUR_NOTES + back(3, stop),
        THIRD + FOUR_NOTES,
      ),
      'id',
    )
    assert.deepEqual(
      performScore(score).measures.map(({ measure }) => measure),
      [0, 1, 0, 1, 0, 2],
    )
    assert.deepEqual(report.items, [])
  })

  test('is reported when it is played less often', () => {
    const { report } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + FOUR_NOTES + back(4)),
      'id',
    )
    assert.deepEqual(report.items, [
      {
        what: 'Repeats to be played 4 times, now 2',
        outcome: 'changed',
        count: 1,
        firstMeasure: 0,
      },
    ])
  })
})

test('an ending for a pass no repeat reaches is dropped', () => {
  const ending =
    '<barline location="left"><ending number="999999999" type="start"/>' +
    '</barline>'
  const { score, report } = importMusicXml(
    document('Recorder', PLAIN_ATTRIBUTES + ending + FOUR_NOTES),
    'id',
  )
  assert.equal(score.measures[0]?.ending, undefined)
  assert.equal(report.items[0]?.what, 'Endings with no usable number')
})

test('a transposition whose steps and semitones disagree is still read', () => {
  const attributes = PLAIN_ATTRIBUTES.replace(
    '</attributes>',
    '<transpose><diatonic>40</diatonic><chromatic>-2</chromatic></transpose>' +
      '</attributes>',
  )
  const { score } = importMusicXml(
    document('Clarinet in Bb', attributes + quarter('C')),
    'id',
  )
  assert.deepEqual(voicesAt(score, 0), [['B3']])
})

describe('a file larger than any real score is refused', () => {
  const damaged = 'The file may be damaged.'
  const longMeasure = 'Measure 1 is too long. ' + damaged
  for (const [name, inside, message] of [
    [
      'by its staves',
      quarter('C', '<staff>200000000</staff>'),
      `A part has 200000000 staves. ${damaged}`,
    ],
    [
      'by the length of a note',
      '<note><rest/><duration>40000000</duration></note>',
      longMeasure,
    ],
    [
      'by a move forward in time',
      `<forward><duration>40000000</duration></forward>${quarter('C')}`,
      longMeasure,
    ],
    [
      'by the beats of a measure',
      '<attributes><time><beats>4000000</beats><beat-type>4</beat-type>' +
        '</time></attributes>',
      longMeasure,
    ],
    [
      'by how far it transposes',
      '<attributes><transpose><chromatic>0</chromatic>' +
        '<octave-change>1000</octave-change></transpose></attributes>',
      `A part is transposed 12000 semitones. ${damaged}`,
    ],
  ] as const) {
    test(name, () => {
      const xml = document('Recorder', PLAIN_ATTRIBUTES + inside)
      assert.throws(() => importMusicXml(xml, 'id'), {
        name: 'MusicXmlError',
        message,
      })
    })
  }

  test('by how deep its elements are nested', () => {
    const deep = '<a>'.repeat(20_000) + '</a>'.repeat(20_000)
    assert.throws(() => importMusicXml(document('Recorder', deep), 'id'), {
      name: 'MusicXmlError',
      message: 'The elements of the XML file are nested too deeply to read.',
    })
  })

  test('by its number of measures', () => {
    const xml =
      `<score-partwise><part>${'<measure/>'.repeat(1001)}</part>` +
      `${'<part/>'.repeat(199)}</score-partwise>`
    assert.throws(() => importMusicXml(xml, 'id'), {
      name: 'MusicXmlError',
      message: 'The score is too large to import: 200 parts of 1001 measures.',
    })
  })

  test('by its number of parts', () => {
    const xml =
      '<score-partwise><part><measure/></part>' +
      `${'<part/>'.repeat(500)}</score-partwise>`
    assert.throws(() => importMusicXml(xml, 'id'), {
      name: 'MusicXmlError',
      message: 'The score is too large to import: 501 parts of 1 measures.',
    })
  })

  test('by many measures that are each only just short enough', () => {
    const time =
      '<attributes><time><beats>4000</beats><beat-type>4</beat-type></time>' +
      '</attributes>'
    const empty = Array.from({ length: 2000 }, () => '')
    assert.throws(
      () => importMusicXml(document('Recorder', time, ...empty), 'id'),
      { name: 'MusicXmlError', message: 'The score is too long to import.' },
    )
  })
})

describe('a file that is no usable score is refused', () => {
  for (const [name, xml, message] of [
    [
      'score-timewise',
      '<score-timewise/>',
      'A score-timewise MusicXML file. Only score-partwise is read.',
    ],
    ['other XML', '<html/>', 'The file is not a MusicXML score.'],
    ['broken XML', '<score-partwise>', 'The file is not well-formed XML.'],
    ['no measures', '<score-partwise/>', 'The MusicXML file has no measures.'],
  ] as const) {
    test(name, () => {
      assert.throws(() => importMusicXml(xml, 'id'), {
        name: 'MusicXmlError',
        message,
      })
    })
  }
})

// A note's fingering and plucking finger, as a file writes them.
function technical(inside: string): string {
  return `<notations><technical>${inside}</technical></notations>`
}

const PIANO_ATTRIBUTES =
  '<attributes><divisions>4</divisions><staves>2</staves>' +
  '<clef number="1"><sign>G</sign><line>2</line></clef>' +
  '<clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
const BACK_A_MEASURE = '<backup><duration>16</duration></backup>'

function notesAt(score: Score, staff: number, voice = 0) {
  return staffMeasureAt(score, { part: 0, staff, measure: 0 }).voices[
    voice
  ]?.events.map((event) => event.notes)
}

describe('fingerings', () => {
  test("a piano's are read, with a side only where it is not the hand's own", () => {
    const upper = [
      quarter('C', `<staff>1</staff>${technical('<fingering>1</fingering>')}`),
      quarter(
        'D',
        '<staff>1</staff>' +
          technical('<fingering placement="above">2</fingering>'),
      ),
      quarter(
        'E',
        '<staff>1</staff>' +
          technical('<fingering placement="below">3</fingering>'),
      ),
      quarter('F', '<staff>1</staff>'),
    ]
    const lower = [
      quarter(
        'C',
        '<staff>2</staff>' +
          technical('<fingering placement="below">5</fingering>'),
        '5',
      ),
      quarter(
        'D',
        '<staff>2</staff>' +
          technical('<fingering placement="above">4</fingering>'),
        '5',
      ),
      quarter(
        'E',
        `<staff>2</staff>${technical('<fingering>3</fingering>')}`,
        '5',
      ),
      quarter('F', '<staff>2</staff>', '5'),
    ]
    const { score, report } = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES + upper.join('') + BACK_A_MEASURE + lower.join(''),
      ),
      'id',
    )
    assert.deepEqual(notesAt(score, 0), [
      [{ step: 'C', alter: 0, octave: 4, finger: 1 }],
      [{ step: 'D', alter: 0, octave: 4, finger: 2 }],
      [{ step: 'E', alter: 0, octave: 4, finger: 3, fingerSide: 'below' }],
      [{ step: 'F', alter: 0, octave: 4 }],
    ])
    assert.deepEqual(notesAt(score, 1), [
      [{ step: 'C', alter: 0, octave: 4, finger: 5 }],
      [{ step: 'D', alter: 0, octave: 4, finger: 4, fingerSide: 'above' }],
      [{ step: 'E', alter: 0, octave: 4, finger: 3 }],
      [{ step: 'F', alter: 0, octave: 4 }],
    ])
    assert.deepEqual(report.items, [])
  })

  test('each note of a chord has its own', () => {
    const above = (step: string, finger: number) =>
      `<note><chord/><pitch><step>${step}</step><octave>4</octave></pitch>` +
      '<duration>4</duration><voice>1</voice><type>quarter</type>' +
      `${technical(`<fingering>${finger}</fingering>`)}</note>`
    const chord =
      quarter('C', technical('<fingering>1</fingering>')) +
      above('E', 3) +
      above('G', 5)
    const { score, report } = importMusicXml(
      document('Piano', PIANO_ATTRIBUTES + chord),
      'id',
    )
    assert.deepEqual(notesAt(score, 0)?.[0], [
      { step: 'C', alter: 0, octave: 4, finger: 1 },
      { step: 'E', alter: 0, octave: 4, finger: 3 },
      { step: 'G', alter: 0, octave: 4, finger: 5 },
    ])
    assert.deepEqual(report.items, [])
  })

  test("two voices on a staff keep to their own sides, whatever the staff's", () => {
    const upper = quarter(
      'G',
      technical('<fingering placement="above">5</fingering>'),
    )
    const under = quarter(
      'C',
      technical('<fingering placement="below">1</fingering>'),
      '2',
    )
    const back = '<backup><duration>4</duration></backup>'
    const { score } = importMusicXml(
      document('Piano', PIANO_ATTRIBUTES + upper + back + under),
      'id',
    )
    assert.deepEqual(notesAt(score, 0, 0)?.[0], [
      { step: 'G', alter: 0, octave: 4, finger: 5 },
    ])
    assert.deepEqual(notesAt(score, 0, 1)?.[0], [
      { step: 'C', alter: 0, octave: 4, finger: 1 },
    ])
  })

  test("a guitar's fretting finger, an open string's 0, and its plucking finger are read", () => {
    const notes =
      quarter('E', technical('<fingering>0</fingering><pluck>p</pluck>')) +
      quarter('F', technical('<fingering>1</fingering>')) +
      quarter('G', technical('<pluck placement="above">i</pluck>')) +
      quarter('A')
    const { score, report } = importMusicXml(
      document('Guitar', PLAIN_ATTRIBUTES + notes),
      'id',
    )
    assert.deepEqual(notesAt(score, 0), [
      [{ step: 'E', alter: 0, octave: 3, finger: 0, pluck: 'p' }],
      [{ step: 'F', alter: 0, octave: 3, finger: 1 }],
      [{ step: 'G', alter: 0, octave: 3, pluck: 'i' }],
      [{ step: 'A', alter: 0, octave: 3 }],
    ])
    assert.deepEqual(report.items, [])
  })

  test("a plucking finger's side is kept only where it is not its voice's own", () => {
    const pluck = (step: string, placement: string, voice: string) =>
      quarter(
        step,
        technical(`<pluck placement="${placement}">p</pluck>`),
        voice,
      )
    const upper = ['above', 'below', 'above', 'above'].map((side) =>
      pluck('G', side, '1'),
    )
    const lower = ['below', 'above', 'below', 'below'].map((side) =>
      pluck('E', side, '2'),
    )
    const { score, report } = importMusicXml(
      document(
        'Guitar',
        PLAIN_ATTRIBUTES + upper.join('') + BACK_A_MEASURE + lower.join(''),
      ),
      'id',
    )
    const sides = (voice: number) =>
      notesAt(score, 0, voice)?.map(([note]) => note?.pluckSide)
    assert.deepEqual(sides(0), [undefined, 'below', undefined, undefined])
    assert.deepEqual(sides(1), [undefined, 'above', undefined, undefined])
    assert.deepEqual(report.items, [])
  })

  test('a recorder part takes none, and the report says so', () => {
    const notes =
      quarter('C', technical('<fingering>1</fingering>')) +
      quarter('D', technical('<pluck>p</pluck>')) +
      quarter('E') +
      quarter('F')
    const { score, report } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + notes),
      'id',
    )
    assert.deepEqual(notesAt(score, 0)?.[0], [
      { step: 'C', alter: 0, octave: 4 },
    ])
    assert.deepEqual(report.items, [
      {
        what: 'Fingerings on a part that is no piano’s or guitar’s',
        outcome: 'dropped',
        count: 1,
        firstMeasure: 0,
      },
      {
        what: 'Plucking fingers on a part that is no guitar’s',
        outcome: 'dropped',
        count: 1,
        firstMeasure: 0,
      },
    ])
  })

  test('a finger to change to, a thumb sign, and a finger the hand has not are left out and reported', () => {
    const notes =
      quarter(
        'C',
        technical(
          '<fingering>3</fingering>' +
            '<fingering substitution="yes">1</fingering>',
        ),
      ) +
      quarter('D', technical('<fingering>T</fingering>')) +
      quarter('E', technical('<fingering>6</fingering>')) +
      quarter('F', technical('<fingering>0</fingering>'))
    const { score, report } = importMusicXml(
      document('Piano', PIANO_ATTRIBUTES + notes),
      'id',
    )
    assert.deepEqual(notesAt(score, 0), [
      [{ step: 'C', alter: 0, octave: 4, finger: 3 }],
      [{ step: 'D', alter: 0, octave: 4 }],
      [{ step: 'E', alter: 0, octave: 4 }],
      [{ step: 'F', alter: 0, octave: 4 }],
    ])
    assert.deepEqual(report.items, [
      {
        what: 'Finger changes, and fingerings that name no one finger',
        outcome: 'dropped',
        count: 4,
        firstMeasure: 0,
      },
    ])
  })
})

describe('fermatas', () => {
  const held = (type: string) =>
    `<notations><fermata type="${type}"/></notations>`

  test('one over a note, one turned over, and one on a rest are read', () => {
    const rest =
      '<note><rest/><duration>4</duration><voice>1</voice>' +
      `<type>quarter</type>${held('upright')}</note>`
    const notes =
      quarter('C', held('upright')) +
      quarter('D', held('inverted')) +
      quarter('E', '<notations><fermata/></notations>') +
      rest
    const { score, report } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + notes),
      'id',
    )
    const events = staffMeasureAt(score, FIRST).voices[0]?.events
    assert.deepEqual(events, [
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 4 }],
        fermata: true,
      },
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'D', alter: 0, octave: 4 }],
        fermata: true,
        fermataSide: 'below',
      },
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'E', alter: 0, octave: 4 }],
        fermata: true,
      },
      { duration: { base: 'quarter', dots: 0 }, notes: [], fermata: true },
    ])
    assert.deepEqual(report.items, [])
  })

  test("a second voice's is under it unless the file has it over", () => {
    const back = '<backup><duration>8</duration></backup>'
    const upper = quarter('G', held('upright')) + quarter('A', held('inverted'))
    const lower =
      quarter('C', held('inverted'), '2') + quarter('D', held('upright'), '2')
    const { score } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + upper + back + lower),
      'id',
    )
    const sides = staffMeasureAt(score, FIRST).voices.map(({ events }) =>
      events.slice(0, 2).map(({ fermata, fermataSide }) => ({
        fermata,
        fermataSide,
      })),
    )
    assert.deepEqual(sides, [
      [
        { fermata: true, fermataSide: undefined },
        { fermata: true, fermataSide: 'below' },
      ],
      [
        { fermata: true, fermataSide: undefined },
        { fermata: true, fermataSide: 'above' },
      ],
    ])
  })

  test('one of another shape becomes a plain one, and one on a barline is left out, and the report says both', () => {
    const notes =
      quarter('C', '<notations><fermata>angled</fermata></notations>') +
      quarter('D') +
      quarter('E') +
      quarter('F') +
      '<barline location="right"><fermata/></barline>'
    const { score, report } = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + notes),
      'id',
    )
    assert.equal(eventAt(score, FIRST).fermata, true)
    assert.deepEqual(report.items, [
      {
        what: 'Fermatas of other shapes, now plain ones',
        outcome: 'changed',
        count: 1,
        firstMeasure: 0,
      },
      {
        what: 'Fermatas on a barline',
        outcome: 'dropped',
        count: 1,
        firstMeasure: 0,
      },
    ])
  })
})

// What stands between notes, as a file writes it. `after` holds the voice,
// the staff, and the sound.
function direction(type: string, after = ''): string {
  return `<direction><direction-type>${type}</direction-type>${after}</direction>`
}

// Where the hairpins and pedals of a staff's first voice start and end,
// measure by measure: '<' or '>' where a hairpin starts and 'P' where the
// pedal goes down, before the event's '.', and ')' or '^' after it where
// one ends.
function runsAt(score: Score, staff = 0): string[] {
  return score.measures.map((_, measure) =>
    (staffMeasureAt(score, { part: 0, staff, measure }).voices[0]?.events ?? [])
      .map(
        (event) =>
          (event.hairpinStart === 'crescendo' ? '<' : '') +
          (event.hairpinStart === 'diminuendo' ? '>' : '') +
          (event.pedalStart ? 'P' : '') +
          '.' +
          (event.hairpinEnd ? ')' : '') +
          (event.pedalEnd ? '^' : ''),
      )
      .join(' '),
  )
}

function reported({ report }: ReturnType<typeof importMusicXml>): string[] {
  return report.items.map(
    (item) =>
      `${item.outcome} ${item.count} from measure ${item.firstMeasure}: ${item.what}`,
  )
}

describe('pedal marks', () => {
  const lower = (step: string) =>
    quarter(step, '<staff>2</staff>', '2').replace(
      '<octave>4</octave>',
      '<octave>3</octave>',
    )
  const pedal = (attributes: string) =>
    direction(`<pedal ${attributes}/>`, '<staff>2</staff>')
  const upper = ['C', 'D', 'E', 'F']
    .map((step) => quarter(step, '<staff>1</staff>'))
    .join('')

  test('a start, a change, and a stop are a pedal, a retake, and a lift', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          pedal('type="start" line="yes"') +
          lower('C') +
          lower('D') +
          pedal('type="change" line="yes"') +
          lower('E') +
          lower('F') +
          pedal('type="stop" line="yes"'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score, 1), ['P. .^ P. .^'])
    assert.deepEqual(reported(imported), [])
  })

  test('"Ped." and a star are the same pedal, read as the line, and a line that only continues says nothing', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          pedal('type="start" sign="yes" line="no"') +
          lower('C') +
          lower('D') +
          lower('E') +
          lower('F'),
        upper +
          BACK_A_MEASURE +
          pedal('type="continue" line="yes"') +
          lower('C') +
          lower('D') +
          pedal('type="stop" sign="yes" line="no"') +
          lower('E') +
          lower('F'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score, 1), ['P. . . .', '. .^ . .'])
    assert.deepEqual(reported(imported), [])
  })

  test('a pedal with no stop is held to the end', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          lower('C') +
          lower('D') +
          pedal('type="start" line="yes"') +
          lower('E') +
          lower('F'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score, 1), ['. . P. .^'])
  })

  test('a pedal that starts on one staff and stops on another, or on none, is one pedal', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          pedal('type="start" line="yes"') +
          lower('C') +
          lower('D') +
          direction('<pedal type="stop" line="yes"/>') +
          lower('E') +
          lower('F'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score, 0), ['. . . .'])
    assert.deepEqual(runsAt(imported.score, 1), ['P. .^ . .'])
    assert.deepEqual(reported(imported), [])
  })

  test('each "Ped." with no star before it is a retake', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          pedal('type="start" sign="yes"') +
          lower('C') +
          lower('D') +
          pedal('type="start" sign="yes"') +
          lower('E') +
          pedal('type="start" sign="yes"') +
          lower('F'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score, 1), ['P. .^ P.^ P.^'])
    assert.deepEqual(reported(imported), [])
  })

  test('a sostenuto pedal, and a pedal on a part that is no piano\u2019s, are dropped and named', () => {
    const sostenuto = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          upper +
          BACK_A_MEASURE +
          pedal('type="sostenuto"') +
          ['C', 'D', 'E', 'F'].map(lower).join(''),
      ),
      'id',
    )
    assert.deepEqual(reported(sostenuto), [
      'dropped 1 from measure 0: Pedal marks other than the sustain pedal\u2019s',
    ])
    const recorder = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + direction('<pedal type="start"/>') + FOUR_NOTES,
      ),
      'id',
    )
    assert.deepEqual(runsAt(recorder.score), ['. . . .'])
    assert.deepEqual(reported(recorder), [
      'dropped 1 from measure 0: Pedal marks on a part that is no piano\u2019s',
    ])
  })
})

describe('hairpins', () => {
  const wedge = (type: string, number = '1') =>
    direction(`<wedge type="${type}" number="${number}"/>`)

  test('a wedge runs from the note at its start to the last note before its stop, across a barline', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          wedge('crescendo') +
          quarter('D') +
          quarter('E') +
          quarter('F'),
        quarter('C') +
          wedge('stop') +
          wedge('diminuendo') +
          quarter('D') +
          quarter('E') +
          quarter('F') +
          wedge('stop'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score), ['. <. . .', '.) >. . .)'])
    assert.deepEqual(reported(imported), [])
  })

  test('a second wedge under the first, and one with no stop, are dropped and named', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          wedge('crescendo') +
          quarter('C') +
          wedge('diminuendo', '2') +
          quarter('D') +
          wedge('stop', '2') +
          quarter('E') +
          wedge('stop') +
          quarter('F'),
        wedge('crescendo') + FOUR_NOTES,
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score), ['. >.) . .', '. . . .'])
    assert.deepEqual(reported(imported), [
      'dropped 1 from measure 0: Crescendo and diminuendo hairpins that overlap another',
      'dropped 1 from measure 1: Crescendo and diminuendo hairpins that miss an end',
    ])
  })

  test('"cresc." with a dashed line is a hairpin as long as the line, and without one it is kept as words', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          direction(
            '<words>cresc.</words></direction-type><direction-type>' +
              '<dashes type="start" number="1"/>',
          ) +
          quarter('C') +
          quarter('D') +
          quarter('E') +
          direction('<dashes type="stop" number="1"/>') +
          quarter('F'),
        direction('<words>dim.</words>') + FOUR_NOTES,
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score), ['<. . .) .', '. . . .'])
    assert.equal(wordsAt(imported.score)[1]?.[0], 'dim.')
    assert.deepEqual(reported(imported), [
      'changed 1 from measure 0: The words cresc. and dim. with a line, now hairpins',
    ])
  })
})

// The words at each event of a staff's first voice, measure by measure,
// with a '_' before those under the staff.
function wordsAt(score: Score, staff = 0): (string | undefined)[][] {
  return score.measures.map((_, measure) =>
    (
      staffMeasureAt(score, { part: 0, staff, measure }).voices[0]?.events ?? []
    ).map((event) => (event.wordsBelow ? `_${event.words}` : event.words)),
  )
}

describe('words and rehearsal marks', () => {
  test('words at a note are kept on their side, and the runs of one text are one text', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          direction('<words>dolce</words>').replace(
            '<direction>',
            '<direction placement="below">',
          ) +
          quarter('C') +
          direction(
            '<words>1</words><words>er</words><words> Couplet</words>',
          ) +
          quarter('D') +
          quarter('E') +
          quarter('F'),
      ),
      'id',
    )
    assert.deepEqual(wordsAt(imported.score), [
      ['_dolce', '1er Couplet', undefined, undefined],
    ])
    assert.deepEqual(reported(imported), [])
  })

  test('letters of a dynamic written as words are that dynamic', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + direction('<words>sfz</words>') + FOUR_NOTES,
      ),
      'id',
    )
    const [first] =
      staffMeasureAt(imported.score, {
        part: 0,
        staff: 0,
        measure: 0,
      }).voices[0]?.events ?? []
    assert.equal(first?.dynamic, 'sfz')
    assert.equal(first?.words, undefined)
    assert.deepEqual(reported(imported), [])
  })

  test('"Ped." and a star written as words are the pedal, down and up', () => {
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          direction('<words>Ped.</words>', '<staff>1</staff>') +
          quarter('C') +
          quarter('D') +
          direction('<words>*</words>', '<staff>1</staff>') +
          quarter('E') +
          quarter('F'),
      ),
      'id',
    )
    assert.deepEqual(runsAt(imported.score), ['P. .^ . .'])
    assert.deepEqual(wordsAt(imported.score), [
      [undefined, undefined, undefined, undefined],
    ])
    assert.deepEqual(reported(imported), [])
  })

  test('"8va" written as a word is an octave line up to "loco", and its notes sound an octave over where they are printed', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          direction('<words>8va</words>') +
          quarter('D') +
          quarter('E') +
          direction('<words>loco</words>') +
          quarter('F'),
      ),
      'id',
    )
    const part = imported.score.parts[0]
    assert.deepEqual(part?.staves[0]?.octaveLines, [
      {
        kind: '8va',
        from: { measure: 0, tick: 6720 },
        to: { measure: 0, tick: 20160 },
      },
    ])
    assert.deepEqual(
      part?.staves[0]?.measures[0]?.voices[0]?.events.map(
        (event) => event.notes[0]?.octave,
      ),
      [4, 5, 5, 4],
    )
    assert.deepEqual(reported(imported), [])
  })

  test('a line written as a word that takes a note past the octaves a score has is dropped and named, and the score can be saved and opened', () => {
    const inOctave = (note: string, octave: number) =>
      note.replace('<octave>4</octave>', `<octave>${octave}</octave>`)
    const small = quarter('C')
      .replace('<note>', '<note><grace/>')
      .replace('<duration>4</duration>', '')
    for (const [word, under, first] of [
      ['8va', inOctave(quarter('C'), 9), 'C9'],
      ['8vb', inOctave(quarter('C'), 0), 'C0'],
      ['15ma', inOctave(small, 8) + quarter('C'), 'C4'],
    ] as const) {
      const imported = importMusicXml(
        document(
          'Recorder',
          PLAIN_ATTRIBUTES +
            direction(`<words>${word}</words>`) +
            under +
            quarter('D') +
            direction('<words>loco</words>') +
            quarter('E') +
            quarter('F'),
        ),
        'id',
      )
      const { score } = imported
      assert.deepEqual(voicesAt(score, 0), [[first, 'D4', 'E4', 'F4']])
      assert.equal(score.parts[0]?.staves[0]?.octaveLines, undefined)
      assert.deepEqual(reported(imported), [
        'dropped 1 from measure 0: ' +
          'Octave lines that take a note past the octaves a score has',
      ])
      assert.deepEqual(scoreFromFile(scoreToFile(score), 'id'), score)
    }
  })

  test('a rehearsal mark is kept at its measure', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + FOUR_NOTES,
        direction('<rehearsal>B</rehearsal>') + FOUR_NOTES,
      ),
      'id',
    )
    assert.deepEqual(
      imported.score.measures.map((meta) => meta.rehearsal),
      [undefined, 'B'],
    )
    assert.deepEqual(reported(imported), [])
  })

  test('words where no note is are dropped and named', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + direction('<words>dolce</words>'),
      ),
      'id',
    )
    assert.deepEqual(reported(imported), [
      'dropped 1 from measure 0: Words with no note of their own',
    ])
  })
})

describe('tempo words', () => {
  const words = (text: string) => `<words>${text}</words>`
  const metronome = (perMinute: string) =>
    '<metronome><beat-unit>quarter</beat-unit>' +
    `<per-minute>${perMinute}</per-minute></metronome>`
  const tempoOf = (inside: string, measure = 0) => {
    const imported = importMusicXml(
      document('Recorder', PLAIN_ATTRIBUTES + inside + FOUR_NOTES, FOUR_NOTES),
      'id',
    )
    const { tempo, tempoWords } = imported.score.measures[measure] ?? {}
    return { tempo, tempoWords, reported: reported(imported) }
  }

  test('a word that names a tempo is kept, with the number only where the page prints one', () => {
    assert.deepEqual(tempoOf(direction(words('Allegro'))), {
      tempo: undefined,
      tempoWords: 'Allegro',
      reported: [],
    })
    assert.deepEqual(
      tempoOf(direction(words('Allegro'), '<sound tempo="144"/>')),
      { tempo: undefined, tempoWords: 'Allegro', reported: [] },
    )
    assert.deepEqual(
      tempoOf(
        direction(
          `${words('Andante')}</direction-type><direction-type>${metronome('72')}`,
          '<sound tempo="72"/>',
        ),
      ),
      { tempo: 72, tempoWords: 'Andante', reported: [] },
    )
  })

  test('a word played at another speed than its own keeps the file\u2019s number', () => {
    assert.deepEqual(
      tempoOf(direction(words('Allegro'), '<sound tempo="126"/>')),
      { tempo: 126, tempoWords: 'Allegro', reported: [] },
    )
  })

  test('words that name no tempo are kept beside a number, and a metronome mark with no number leaves the words to say the tempo', () => {
    assert.deepEqual(
      tempoOf(direction(words('Con moto'), '<sound tempo="96"/>')),
      { tempo: 96, tempoWords: 'Con moto', reported: [] },
    )
    assert.deepEqual(
      tempoOf(
        direction(
          `${words('Andante')}</direction-type><direction-type>${metronome('')}`,
        ),
      ),
      { tempo: undefined, tempoWords: 'Andante', reported: [] },
    )
  })

  test('a number at the start of a measure and a "rit." inside it are both kept, and how a program plays the "rit." is not', () => {
    const inside = (start: string, later: string) => {
      const imported = importMusicXml(
        document(
          'Recorder',
          PLAIN_ATTRIBUTES +
            start +
            quarter('C') +
            quarter('D') +
            later +
            quarter('E') +
            quarter('F'),
        ),
        'id',
      )
      const { tempo, tempoWords } = imported.score.measures[0] ?? {}
      return { tempo, tempoWords, reported: reported(imported) }
    }
    const kept = {
      tempo: 144,
      tempoWords: 'rit.',
      reported: [
        'changed 1 from measure 0: Tempo changes inside a measure, now at its start',
      ],
    }
    const number = direction(metronome('144'), '<sound tempo="144"/>')
    assert.deepEqual(inside(number, direction(words('rit.'))), kept)
    assert.deepEqual(
      inside(number, direction(words('rit.'), '<sound tempo="60"/>')),
      kept,
    )
    assert.deepEqual(
      inside('<sound tempo="144"/>', direction(words('rit.'))),
      kept,
    )
  })

  test('words about speed that give none are kept, and the report says that they change nothing', () => {
    for (const said of ['Moderately', 'Slowly', 'Lively', 'Molto allegro']) {
      assert.deepEqual(tempoOf(direction(words(said))), {
        tempo: undefined,
        tempoWords: said,
        reported: [
          'changed 1 from measure 0: Tempo words that give no speed, kept with no change of speed',
        ],
      })
    }
  })

  test('words that change the speed or go back to one are kept and played, and words about something else are no tempo', () => {
    for (const said of [
      ...['rit.', 'accel.', 'a tempo', 'Rallentando'],
      ...['ritenuto', 'riten.', 'poco rit.', 'Tempo I', 'Tempo primo'],
    ]) {
      assert.deepEqual(tempoOf(direction(words(said))), {
        tempo: undefined,
        tempoWords: said,
        reported: [],
      })
    }
    assert.deepEqual(tempoOf(direction(words('dolce'))), {
      tempo: undefined,
      tempoWords: undefined,
      reported: [],
    })
  })
})

describe('jumps', () => {
  const marksOf = (...measures: string[]) => {
    const imported = importMusicXml(
      document(
        'Recorder',
        ...measures.map(
          (inside, index) =>
            (index === 0 ? PLAIN_ATTRIBUTES : '') + FOUR_NOTES + inside,
        ),
      ),
      'id',
    )
    return {
      marks: imported.score.measures.map(
        ({ segno, coda, toCoda, fine, jump }) =>
          [
            segno && 'segno',
            coda && 'coda',
            toCoda && 'toCoda',
            fine && 'fine',
            jump,
          ].filter(Boolean),
      ),
      reported: reported(imported),
    }
  }
  const words = (text: string, sound: string) =>
    direction(`<words>${text}</words>`, `<sound ${sound}/>`)

  test('the signs, the words, and what a sound tells a player are each read on their measure', () => {
    assert.deepEqual(
      marksOf(
        direction('<segno/>', '<sound segno="1"/>'),
        words('To Coda', 'tocoda="2"'),
        words('Fine', 'fine="yes"'),
        words('D.S. al Coda', 'dalsegno="1"'),
        direction('<coda/>', '<sound coda="2"/>'),
      ),
      {
        marks: [['segno'], ['toCoda'], ['fine'], ['dsAlCoda'], ['coda']],
        reported: [],
      },
    )
  })

  const jumps = [
    ['D.C.', 'dacapo="yes"', 'dc'],
    ['D.C. al Fine', 'dacapo="yes"', 'dcAlFine'],
    ['D.C. al Coda', 'dacapo="yes"', 'dcAlCoda'],
    ['D.S.', 'dalsegno="1"', 'ds'],
    ['D.S. al Fine', 'dalsegno="1"', 'dsAlFine'],
    ['Dal Segno al Coda', 'dalsegno="1"', 'dsAlCoda'],
  ] as const
  for (const [text, sound, jump] of jumps) {
    test(`"${text}" is read with its sound, and from its words alone`, () => {
      assert.deepEqual(marksOf(words(text, sound)).marks, [[jump]])
      assert.deepEqual(marksOf(direction(`<words>${text}</words>`)), {
        marks: [[jump]],
        reported: [],
      })
    })
  }

  test('the words of a jump count beside a sound that says something else, or says less', () => {
    for (const sound of ['tempo="100"', 'dynamics="80"', 'dacapo="yes"']) {
      assert.deepEqual(marksOf(words('D.C. al Fine', sound)).marks, [
        ['dcAlFine'],
      ])
    }
    assert.deepEqual(marksOf(words('Fine', 'tempo="100"')).marks, [['fine']])
    // The sound may stand by itself after the words, or before them.
    const alone = direction('<words>D.C. al Fine</words>')
    const sound = '<sound dacapo="yes"/>'
    assert.deepEqual(marksOf(alone + sound, sound + alone).marks, [
      ['dcAlFine'],
      ['dcAlFine'],
    ])
  })

  test('a sign printed as a part of a jump\u2019s words is no place to go to', () => {
    const typed = (...marks: string[]) =>
      direction(marks.join('</direction-type><direction-type>'))
    assert.deepEqual(
      marksOf(
        direction('<segno/>'),
        typed('<words>To Coda</words>', '<coda/>'),
        typed('<words>To</words>', '<coda/>'),
        direction('<words>To Coda</words>') + direction('<coda/>'),
        typed('<words>D.S.</words>', '<segno/>', '<words>al Coda</words>'),
        direction('<coda/>'),
      ).marks,
      [['segno'], ['toCoda'], ['toCoda'], ['toCoda'], ['dsAlCoda'], ['coda']],
    )
  })

  test('a sound that says no to a D.C. is none', () => {
    assert.deepEqual(marksOf(words('dolce', 'dacapo="no"')), {
      marks: [[]],
      reported: ['dropped 1 from measure 0: Words with no note of their own'],
    })
  })

  test('a segno on a left barline is at its measure\u2019s start', () => {
    assert.deepEqual(
      marksOf('', '<barline location="left"><segno/></barline>').marks,
      [[], ['segno']],
    )
  })
})

describe('octave lines', () => {
  const QUARTER_TICKS = 6720
  const shift = (attributes: string, more = '') =>
    direction(`<octave-shift ${attributes}/>`, more)
  const at = (measure: number, quarter: number) => ({
    measure,
    tick: quarter * QUARTER_TICKS,
  })
  const linesAt = (score: Score, staff = 0) =>
    score.parts[0]?.staves[staff]?.octaveLines

  test('a file from Sibelius stops a line before its last note, so there a line takes in the notes that start where it stops', () => {
    const fromSibelius = (software: string, ...measures: string[]) =>
      importMusicXml(
        document('Recorder', ...measures).replace(
          '<part-list>',
          '<identification><encoding>' +
            `<software>${software}</software>` +
            '</encoding></identification><part-list>',
        ),
        'test',
      )
    const notes =
      PLAIN_ATTRIBUTES +
      shift('type="down" size="8"') +
      quarter('C') +
      quarter('D') +
      shift('type="stop" size="8"') +
      quarter('E') +
      quarter('F')
    for (const software of ['Sibelius 2023.5', 'Dolet 6.6 for Sibelius']) {
      const imported = fromSibelius(software, notes)
      assert.deepEqual(linesAt(imported.score), [
        { kind: '8va', from: at(0, 0), to: at(0, 3) },
      ])
      assert.deepEqual(imported.report.items, [])
    }
    // Another program's file stops it after the last note.
    assert.deepEqual(linesAt(fromSibelius('Finale 27', notes).score), [
      { kind: '8va', from: at(0, 0), to: at(0, 2) },
    ])
    // A line over one note starts and stops before it, and one whose last
    // note is the first of a measure may stop at the barline before it.
    const one = fromSibelius(
      'Sibelius 2023.5',
      PLAIN_ATTRIBUTES +
        quarter('C') +
        shift('type="down" size="8"') +
        shift('type="stop" size="8"') +
        quarter('D') +
        quarter('E') +
        shift('type="up" size="8"') +
        quarter('F') +
        shift('type="stop" size="8"'),
      quarter('C') + quarter('D') + quarter('E') + quarter('F'),
    )
    assert.deepEqual(linesAt(one.score), [
      { kind: '8va', from: at(0, 1), to: at(0, 2) },
      { kind: '8vb', from: at(0, 3), to: at(1, 1) },
    ])
    assert.deepEqual(one.report.items, [])
  })

  test('a shift down is an 8va, a line over notes written lower than they sound, and the notes keep the pitch the file gives', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          shift('type="down" size="8"') +
          quarter('D') +
          quarter('E') +
          shift('type="stop" size="8"') +
          quarter('F'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(imported.score), [
      { kind: '8va', from: at(0, 1), to: at(0, 3) },
    ])
    assert.deepEqual(voicesAt(imported.score, 0), [['C4', 'D4', 'E4', 'F4']])
    assert.deepEqual(reported(imported), [])
  })

  test('a shift up is an 8vb, a line under notes written higher than they sound', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          shift('type="up" size="8"') +
          FOUR_NOTES +
          shift('type="stop" size="8"'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(imported.score), [
      { kind: '8vb', from: at(0, 0), to: at(1, 0) },
    ])
    assert.deepEqual(voicesAt(imported.score, 0), [['C4', 'D4', 'E4', 'F4']])
    assert.deepEqual(reported(imported), [])
  })

  test('a size of 15 is two octaves, down a 15ma and up a 15mb, and no size is one octave', () => {
    const kindOf = (attributes: string) =>
      linesAt(
        importMusicXml(
          document(
            'Recorder',
            PLAIN_ATTRIBUTES +
              shift(attributes) +
              FOUR_NOTES +
              shift('type="stop"'),
          ),
          'test',
        ).score,
      )?.map(({ kind }) => kind)
    assert.deepEqual(kindOf('type="down" size="15"'), ['15ma'])
    assert.deepEqual(kindOf('type="up" size="15"'), ['15mb'])
    assert.deepEqual(kindOf('type="down"'), ['8va'])
  })

  test('a line goes on over a barline, with or without the file saying that it continues, up to its stop', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          shift('type="down"') +
          FOUR_NOTES.slice(quarter('C').length),
        shift('type="continue" size="8"') +
          quarter('C') +
          quarter('D') +
          shift('type="stop"') +
          quarter('E') +
          quarter('F'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(imported.score), [
      { kind: '8va', from: at(0, 1), to: at(1, 2) },
    ])
    assert.deepEqual(reported(imported), [])
  })

  test('a line that stops with a measure ends at the barline', () => {
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          shift('type="down"') +
          FOUR_NOTES +
          shift('type="stop"'),
        FOUR_NOTES,
      ),
      'test',
    )
    assert.deepEqual(linesAt(imported.score), [
      { kind: '8va', from: at(0, 0), to: at(1, 0) },
    ])
  })

  test('an offset moves where a line is drawn and not the notes it is over', () => {
    const offset = '<offset>-4</offset>'
    const imported = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          shift('type="down"', offset) +
          quarter('D') +
          quarter('E') +
          shift('type="stop"', offset) +
          quarter('F'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(imported.score), [
      { kind: '8va', from: at(0, 1), to: at(0, 3) },
    ])
  })

  test('each staff of a piano has its own lines', () => {
    const lower = (step: string) =>
      quarter(step, '<staff>2</staff>', '2').replace(
        '<octave>4</octave>',
        '<octave>1</octave>',
      )
    const imported = importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          ['C', 'D', 'E', 'F']
            .map((step) => quarter(step, '<staff>1</staff>'))
            .join('') +
          BACK_A_MEASURE +
          shift('type="up" size="8"', '<staff>2</staff>') +
          ['C', 'D', 'E', 'F'].map(lower).join('') +
          shift('type="stop" size="8"', '<staff>2</staff>'),
      ),
      'test',
    )
    assert.equal(linesAt(imported.score, 0), undefined)
    assert.deepEqual(linesAt(imported.score, 1), [
      { kind: '8vb', from: at(0, 0), to: at(1, 0) },
    ])
    assert.deepEqual(voicesAt(imported.score, 0, 1), [['C1', 'D1', 'E1', 'F1']])
    assert.deepEqual(reported(imported), [])
  })

  // A piano's measure with a line on each staff, each started with these
  // attributes, and the stops that follow the lower staff's notes.
  const bothStaves = (upper: string, lower: string, stops: string) =>
    importMusicXml(
      document(
        'Piano',
        PIANO_ATTRIBUTES +
          shift(upper, '<staff>1</staff>') +
          ['C', 'D', 'E', 'F']
            .map((step) => quarter(step, '<staff>1</staff>'))
            .join('') +
          BACK_A_MEASURE +
          quarter('C', '<staff>2</staff>', '2') +
          shift(lower, '<staff>2</staff>') +
          ['D', 'E']
            .map((step) => quarter(step, '<staff>2</staff>', '2'))
            .join('') +
          stops +
          quarter('F', '<staff>2</staff>', '2'),
      ),
      'test',
    )

  test('a stop ends the line of its number, whichever staff the file says the stop on', () => {
    const imported = bothStaves(
      'type="down" number="1"',
      'type="up" number="2"',
      shift('type="stop" number="2"', '<staff>1</staff>'),
    )
    assert.deepEqual(linesAt(imported.score, 1), [
      { kind: '8vb', from: at(0, 1), to: at(0, 3) },
    ])
    assert.equal(linesAt(imported.score, 0), undefined)
    assert.deepEqual(reported(imported), [
      'dropped 1 from measure 0: Octave lines that miss an end',
    ])
  })

  test('where two staves have a line open under one number, a stop ends the line of its own staff', () => {
    const imported = bothStaves(
      'type="down"',
      'type="up"',
      shift('type="stop"', '<staff>2</staff>') +
        shift('type="stop"', '<staff>1</staff>'),
    )
    assert.deepEqual(linesAt(imported.score, 1), [
      { kind: '8vb', from: at(0, 1), to: at(0, 3) },
    ])
    assert.deepEqual(linesAt(imported.score, 0), [
      { kind: '8va', from: at(0, 0), to: at(0, 3) },
    ])
    assert.deepEqual(reported(imported), [])
  })

  test('a line is held to its notes: it starts with the first note after its start and ends with the last before its stop, and one over rests alone is left out and said', () => {
    const rest = '<note><rest/><duration>4</duration><voice>1</voice></note>'
    const held = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          shift('type="down"') +
          rest +
          quarter('D') +
          quarter('E') +
          rest +
          shift('type="stop"'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(held.score), [
      { kind: '8va', from: at(0, 1), to: at(0, 3) },
    ])
    assert.deepEqual(reported(held), [])
    const empty = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          quarter('C') +
          shift('type="down"') +
          rest +
          rest +
          shift('type="stop"') +
          quarter('F'),
      ),
      'test',
    )
    assert.equal(linesAt(empty.score), undefined)
    assert.deepEqual(reported(empty), [
      'dropped 1 from measure 0: Octave lines that have no note under them',
    ])
  })

  test('a line that never stops, one under another, and one of three octaves are left out and said', () => {
    const open = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES + shift('type="down"') + FOUR_NOTES,
      ),
      'test',
    )
    assert.equal(linesAt(open.score), undefined)
    assert.deepEqual(reported(open), [
      'dropped 1 from measure 0: Octave lines that miss an end',
    ])
    const twice = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          shift('type="down"') +
          quarter('C') +
          shift('type="up"') +
          quarter('D') +
          quarter('E') +
          shift('type="stop"') +
          quarter('F'),
      ),
      'test',
    )
    assert.deepEqual(linesAt(twice.score), [
      { kind: '8va', from: at(0, 0), to: at(0, 3) },
    ])
    assert.deepEqual(reported(twice), [
      'dropped 1 from measure 0: Octave lines that overlap another',
    ])
    const three = importMusicXml(
      document(
        'Recorder',
        PLAIN_ATTRIBUTES +
          shift('type="down" size="22"') +
          FOUR_NOTES +
          shift('type="stop" size="22"'),
      ),
      'test',
    )
    assert.equal(linesAt(three.score), undefined)
    assert.deepEqual(reported(three), [
      'dropped 1 from measure 0: Octave lines of three octaves (the notes keep their pitch)',
    ])
  })
})

// A small note before the next note, with what its `grace` element says.
function small(step: string, grace: string, after = ''): string {
  return (
    `<note>${grace}<pitch><step>${step}</step><octave>4</octave></pitch>` +
    `<voice>1</voice><type>eighth</type>${after}</note>`
  )
}

function slurMark(type: string, number: string): string {
  return `<notations><slur type="${type}" number="${number}"/></notations>`
}

test('small notes are read onto the note they lead to, with their stroke and their slur', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        small('D', '<grace slash="yes"/>', slurMark('start', '2')) +
        quarter('E', slurMark('stop', '2')) +
        small('F', '<grace/>') +
        small('G', '<grace/>') +
        quarter('A') +
        quarter('B') +
        quarter('C'),
    ),
    'id',
  )
  const events = staffMeasureAt(score, FIRST).voices[0]?.events ?? []
  assert.deepEqual(
    events.map(({ grace }) => grace),
    [
      {
        pitches: [{ step: 'D', alter: 0, octave: 4 }],
        slashed: true,
        slurred: true,
      },
      {
        pitches: [
          { step: 'F', alter: 0, octave: 4 },
          { step: 'G', alter: 0, octave: 4 },
        ],
      },
      undefined,
      undefined,
    ],
  )
  assert.deepEqual(
    events.map(({ slurStart, slurEnd }) => [slurStart, slurEnd]),
    [
      [undefined, undefined],
      [undefined, undefined],
      [undefined, undefined],
      [undefined, undefined],
    ],
  )
  assert.deepEqual(report.items, [])
})

test('a slur from a small note that goes on past its note starts on that note', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        small('D', '<grace/>', slurMark('start', '1')) +
        quarter('E') +
        quarter('F', slurMark('stop', '1')) +
        quarter('G') +
        quarter('A'),
    ),
    'id',
  )
  const events = staffMeasureAt(score, FIRST).voices[0]?.events ?? []
  assert.deepEqual(
    events.map(({ slurStart, slurEnd }) => [slurStart, slurEnd]),
    [
      [true, undefined],
      [undefined, true],
      [undefined, undefined],
      [undefined, undefined],
    ],
  )
  assert.deepEqual(eventAt(score, FIRST).grace, {
    pitches: [{ step: 'D', alter: 0, octave: 4 }],
  })
  assert.deepEqual(report.items, [])
})

test('small notes with no note after them, or before a rest, are reported', () => {
  const rest =
    '<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note>'
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        small('D', '<grace/>') +
        rest +
        quarter('E') +
        quarter('F') +
        quarter('G') +
        small('A', '<grace/>') +
        small('B', '<grace/>'),
    ),
    'id',
  )
  const events = staffMeasureAt(score, FIRST).voices[0]?.events ?? []
  assert.deepEqual(
    events.map(({ grace }) => grace),
    [undefined, undefined, undefined, undefined],
  )
  assert.deepEqual(
    report.items.map(({ what, outcome, count }) => [what, outcome, count]),
    [
      [
        'Grace notes before a rest, or before a note that was left out',
        'dropped',
        1,
      ],
      ['Grace notes with no note after them in their measure', 'dropped', 2],
    ],
  )
})

function ornaments(inside: string): string {
  return `<notations><ornaments>${inside}</ornaments></notations>`
}

test('ornaments are read with the accidental over them and a trill’s wavy line', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter(
          'E',
          ornaments(
            '<trill-mark/><accidental-mark>flat</accidental-mark>' +
              '<wavy-line type="start"/><wavy-line type="stop"/>',
          ),
        ) +
        quarter('E', ornaments('<mordent/>')) +
        quarter('E', ornaments('<inverted-mordent/>')) +
        quarter(
          'E',
          ornaments('<turn/><accidental-mark>sharp</accidental-mark>'),
        ),
      PLAIN_ATTRIBUTES +
        quarter('E', ornaments('<inverted-turn/>')) +
        quarter('E') +
        quarter('E') +
        quarter('E'),
    ),
    'id',
  )
  const read = [0, 1].flatMap((measure) =>
    (
      staffMeasureAt(score, { ...FIRST, measure }).voices[0]?.events ?? []
    ).flatMap(({ ornament }) => ornament ?? []),
  )
  assert.deepEqual(read, [
    { kind: 'trill', alter: -1, line: true },
    { kind: 'mordent' },
    { kind: 'invertedMordent' },
    { kind: 'turn', alter: 1 },
    { kind: 'invertedTurn' },
  ])
  assert.deepEqual(report.items, [])
})

test('what an ornament cannot hold is reported: a line past its note, an accidental under a turn, a second ornament, and a line with no trill', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter('E', ornaments('<trill-mark/><wavy-line type="start"/>')) +
        quarter(
          'E',
          ornaments(
            '<turn/><accidental-mark placement="below">flat</accidental-mark>',
          ),
        ) +
        quarter('E', ornaments('<turn/><mordent/>')) +
        quarter('E', ornaments('<wavy-line type="start"/>')),
    ),
    'id',
  )
  const events = staffMeasureAt(score, FIRST).voices[0]?.events ?? []
  assert.deepEqual(
    events.map(({ ornament }) => ornament),
    [
      { kind: 'trill', line: true },
      { kind: 'turn' },
      { kind: 'turn' },
      undefined,
    ],
  )
  assert.deepEqual(
    report.items.map(({ outcome, what }) => [outcome, what]),
    [
      ['changed', 'Wavy lines over several notes, now over the trill’s note'],
      [
        'dropped',
        'Accidentals under a turn, and others an ornament cannot hold',
      ],
      ['dropped', 'Second ornaments on one note'],
      ['dropped', 'Wavy lines with no trill'],
    ],
  )
})

function notations(inside: string): string {
  return `<notations>${inside}</notations>`
}

// One note of a tremolo between two: written as a half, and a quarter long.
function tremoloHalf(step: string, type: string): string {
  return (
    `<note><pitch><step>${step}</step><octave>4</octave></pitch>` +
    '<duration>4</duration><voice>1</voice><type>half</type>' +
    '<time-modification><actual-notes>2</actual-notes>' +
    '<normal-notes>1</normal-notes></time-modification>' +
    ornaments(`<tremolo type="${type}">3</tremolo>`) +
    '</note>'
  )
}

test('an arpeggio, a tremolo, a tremolo between two notes, a glissando, and a slide are read', () => {
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter('C', notations('<arpeggiate/>')) +
        '<note><chord/><pitch><step>E</step><octave>4</octave></pitch>' +
        '<duration>4</duration><voice>1</voice><type>quarter</type>' +
        notations('<arpeggiate/>') +
        '</note>' +
        quarter('E', notations('<arpeggiate direction="down"/>')) +
        quarter('E', ornaments('<tremolo type="single">2</tremolo>')) +
        quarter('E', ornaments('<tremolo>1</tremolo>')),
      tremoloHalf('C', 'start') +
        tremoloHalf('E', 'stop') +
        quarter(
          'E',
          notations(
            '<glissando line-type="wavy" type="start">gliss.</glissando>',
          ),
        ) +
        quarter(
          'G',
          notations(
            '<glissando type="stop"/><slide line-type="solid" type="start"/>',
          ),
        ),
      quarter('C', notations('<slide type="stop"/>')) +
        quarter('C') +
        quarter('C') +
        quarter('C'),
    ),
    'id',
  )
  const read = [0, 1, 2].map((measure) =>
    (staffMeasureAt(score, { ...FIRST, measure }).voices[0]?.events ?? []).map(
      ({ duration, arpeggio, tremolo, tremoloToNext, glissando }) =>
        [
          duration.base,
          arpeggio ?? tremolo ?? tremoloToNext ?? glissando ?? '',
        ].join(' '),
    ),
  )
  assert.deepEqual(read, [
    ['quarter up', 'quarter down', 'quarter 2', 'quarter 1'],
    ['quarter 3', 'quarter ', 'quarter wavy', 'quarter straight'],
    ['quarter ', 'quarter ', 'quarter ', 'quarter '],
  ])
  assert.equal(
    staffMeasureAt(score, FIRST).voices[0]?.events[0]?.notes.length,
    2,
  )
  assert.deepEqual(report.items, [])
})

// A note of a guitar's staff in the file, on a string at a fret.
function fretted(
  step: string,
  [string, fret]: [number, number],
  technical = '',
  others = '',
): string {
  return quarter(
    step,
    notations(
      `${others}<technical><string>${string}</string><fret>${fret}</fret>` +
        `${technical}</technical>`,
    ),
  )
}

// How each note of the first measure leads on, by its string and fret.
function ledOn(score: Score): string[] {
  const { voices } = staffMeasureAt(score, FIRST)
  return (voices[0]?.events ?? []).map(({ notes, glissando }) => {
    const [note] = notes
    return [
      `${note?.string}/${note?.fret}`,
      ...((note?.legato ?? glissando) ? [note?.legato ?? glissando] : []),
    ].join(' ')
  })
}

const SLUR_START = '<slur number="1" type="start"/>'
const SLUR_STOP = '<slur number="1" type="stop"/>'

test('a guitar’s hammer-on, pull-off, and slide are read, a finger going down is pulled off whatever the file calls it, and the slur over them is theirs', () => {
  const { score, report } = importMusicXml(
    document(
      'Guitar',
      PLAIN_ATTRIBUTES +
        fretted(
          'C',
          [2, 1],
          '<hammer-on type="start">H</hammer-on>',
          SLUR_START,
        ) +
        fretted(
          'D',
          [2, 3],
          '<hammer-on type="stop"/><hammer-on type="start">H</hammer-on>',
        ) +
        fretted(
          'C',
          [2, 1],
          '<hammer-on type="stop"/>',
          '<slide type="start"/>',
        ) +
        fretted('E', [2, 5], '', `${SLUR_STOP}<slide type="stop"/>`),
    ),
    'id',
  )
  assert.deepEqual(ledOn(score), [
    '2/1 hammerOn',
    '2/3 pullOff',
    '2/1 slide',
    '2/5',
  ])
  assert.deepEqual(report.items, [])
  const events = staffMeasureAt(score, FIRST).voices[0]?.events ?? []
  assert.ok(events.every(({ slurStart, slurEnd }) => !slurStart && !slurEnd))
})

test('a guitar’s slide with no slur over it goes to a note that is plucked, as a glissando does', () => {
  const { score } = importMusicXml(
    document(
      'Guitar',
      PLAIN_ATTRIBUTES +
        fretted('C', [2, 1], '', '<slide type="start"/>') +
        fretted('D', [2, 3], '', '<slide type="stop"/>') +
        quarter('C') +
        quarter('C'),
    ),
    'id',
  )
  assert.equal(ledOn(score)[0], '2/1 straight')
})

test('a hammer-on over a group of notes, as MuseScore exports one, is on each of them', () => {
  const { score, report } = importMusicXml(
    document(
      'Guitar',
      PLAIN_ATTRIBUTES +
        fretted('C', [2, 1], '', '<hammer-on type="start" number="1"/>') +
        fretted('D', [2, 3]) +
        fretted('C', [2, 1], '', '<hammer-on type="stop" number="1"/>') +
        fretted('D', [2, 3]),
    ),
    'id',
  )
  assert.deepEqual(ledOn(score), ['2/1 hammerOn', '2/3 pullOff', '2/1', '2/3'])
  assert.deepEqual(report.items, [])
})

test('a bend by an amount there is none of is read as the nearest, and a release to another note, a second bend, and one with a bar are left out', () => {
  const bend = (alter: number, others = '') =>
    `<bend><bend-alter>${alter}</bend-alter>${others}</bend>`
  const { score, report } = importMusicXml(
    document(
      'Guitar',
      PLAIN_ATTRIBUTES +
        fretted('D', [2, 3], bend(2.5)) +
        fretted('D', [2, 3], bend(-2)) +
        fretted('D', [2, 3], bend(1) + bend(2)) +
        fretted('D', [2, 3], bend(-2, '<with-bar>dip</with-bar>')),
    ),
    'id',
  )
  const { voices } = staffMeasureAt(score, FIRST)
  assert.deepEqual(
    voices[0]?.events.map(({ notes }) => notes[0]?.bend),
    [{ by: 2 }, undefined, { by: 1 }, undefined],
  )
  assert.deepEqual(
    report.items.map(({ what, outcome, count }) => [what, outcome, count]),
    [
      ['Bends by other amounts, now the nearest', 'changed', 1],
      ['Bends', 'dropped', 2],
      ['Bends after a note’s first, and those of a bar', 'dropped', 1],
    ],
  )
})

test('a hammer-on to a note on another string, and one on a part that is no guitar’s, are left out and reported', () => {
  const start = '<hammer-on type="start">H</hammer-on>'
  const notes =
    PLAIN_ATTRIBUTES +
    fretted('C', [2, 1], start) +
    fretted('E', [1, 0]) +
    quarter('C') +
    quarter('C')
  const onGuitar = importMusicXml(document('Guitar', notes), 'id')
  assert.deepEqual(ledOn(onGuitar.score).slice(0, 2), ['2/1', '1/0'])
  assert.deepEqual(onGuitar.report.items, [
    {
      what: 'Hammer-ons with no note after them on their string',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
  const onRecorder = importMusicXml(document('Recorder', notes), 'id')
  assert.ok(onRecorder.report.items.some(({ what }) => what === 'Hammer-ons'))
})

test('what these marks cannot hold is reported: an arrow up, more than three strokes, a tremolo between a note and a rest, and a glissando to a rest', () => {
  const rest =
    '<note><rest/><duration>4</duration><voice>1</voice>' +
    '<type>quarter</type></note>'
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        quarter('C', notations('<arpeggiate direction="up"/>')) +
        quarter('E', ornaments('<tremolo type="single">4</tremolo>')) +
        quarter('E', notations('<glissando type="start"/>')) +
        rest,
      tremoloHalf('E', 'start') + rest + quarter('E') + quarter('E'),
    ),
    'id',
  )
  const events = [0, 1].flatMap(
    (measure) =>
      staffMeasureAt(score, { ...FIRST, measure }).voices[0]?.events ?? [],
  )
  assert.deepEqual(
    events.map(({ duration, arpeggio, tremolo, tremoloToNext, glissando }) => [
      duration.base,
      arpeggio,
      tremolo,
      tremoloToNext,
      glissando,
    ]),
    [
      ['quarter', 'up', undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
      ['quarter', undefined, undefined, undefined, undefined],
    ],
  )
  assert.deepEqual(
    report.items.map(({ outcome, what }) => `${outcome}: ${what}`),
    [
      'changed: Arpeggio signs with an arrow up, now plain',
      'dropped: Tremolos of other than one to three strokes',
      'dropped: Glissandos with no note after them',
      'dropped: Tremolos between two notes with no second note of their length',
    ],
  )
})

function articulations(inside: string): string {
  return notations(`<articulations>${inside}</articulations>`)
}

function dynamics(name: string): string {
  return (
    '<direction placement="below"><direction-type>' +
    `<dynamics><${name}/></dynamics></direction-type></direction>`
  )
}

test('the dynamics past pp and ff, a staccatissimo, a breath mark, and a caesura are read, and a breath mark after a rest is reported', () => {
  const rest =
    '<note><rest/><duration>4</duration><voice>1</voice>' +
    `<type>quarter</type>${articulations('<breath-mark/>')}</note>`
  const { score, report } = importMusicXml(
    document(
      'Recorder',
      PLAIN_ATTRIBUTES +
        dynamics('ppp') +
        quarter('C', articulations('<staccatissimo/>')) +
        dynamics('fff') +
        quarter('D', articulations('<breath-mark/>')) +
        dynamics('fp') +
        quarter('E', articulations('<caesura/>')) +
        dynamics('sf') +
        quarter('F'),
      dynamics('sfz') +
        quarter('C') +
        dynamics('fz') +
        quarter('D') +
        dynamics('rfz') +
        quarter('E') +
        rest,
    ),
    'id',
  )
  const read = [0, 1].map((measure) =>
    (staffMeasureAt(score, { ...FIRST, measure }).voices[0]?.events ?? []).map(
      ({ dynamic, articulations: marks, breakAfter }) =>
        [dynamic, ...(marks ?? []), breakAfter].filter(Boolean).join(' '),
    ),
  )
  assert.deepEqual(read, [
    ['ppp staccatissimo', 'fff breath', 'fp caesura', 'sf'],
    ['sfz', 'fz', 'rfz', ''],
  ])
  assert.deepEqual(
    report.items.map(({ outcome, what }) => `${outcome}: ${what}`),
    ['dropped: Breath marks'],
  )
})

test('the text of the first page goes over or under the music as it stands on the page, without what the score has elsewhere', () => {
  const credit = (words: string, { page = 1, kind = '', y = 1500 } = {}) =>
    `<credit page="${page}">${kind && `<credit-type>${kind}</credit-type>`}` +
    `<credit-words default-y="${y}">${words}</credit-words></credit>`
  const withCredits = (...credits: string[]) =>
    importMusicXml(
      document('Piano', quarter('C')).replace(
        '<part-list>',
        '<movement-title>Exercise 1</movement-title><defaults><page-layout>' +
          '<page-height>1600</page-height><page-width>1200</page-width>' +
          `</page-layout></defaults>${credits.join('')}<part-list>`,
      ),
      'test',
    )
  const imported = withCredits(
    credit('Exercise 1'),
    credit('N. N.', { kind: 'composer' }),
    credit('All rights reserved', { kind: 'rights', y: 60 }),
    credit('- 12 -', { y: 60 }),
    credit('Hold the first chord down.'),
    credit('Practise in all keys.', { y: 100 }),
    credit('Second page', { page: 2 }),
  )
  const { score } = imported
  assert.equal(score.title, 'Exercise 1')
  assert.equal(score.textAbove, 'Hold the first chord down.')
  assert.equal(score.textBelow, 'Practise in all keys.')
  assert.ok(
    reported(imported).includes(
      'dropped 1 from measure 0: Text printed on later pages',
    ),
  )
  for (const words of [
    '毎日ゆっくり練習すること。',
    'Играть медленно',
    'Ἑλληνικά',
    '1 2 3 4 5',
    '* * *',
  ]) {
    const { textAbove } = withCredits(credit(words)).score
    assert.equal(textAbove, words)
  }
  const long = withCredits(credit('a'.repeat(5001)))
  assert.equal(long.score.textAbove, 'a'.repeat(5000))
  // A text made to be slow to read takes no longer than its length asks.
  const start = performance.now()
  withCredits(credit(`${'-'.repeat(80_000)}a`))
  assert.ok(performance.now() - start < 2000)
  assert.ok(
    reported(long).includes(
      'changed 1 from measure 0: The text above the music, cut: it was too long',
    ),
  )
})

test('a note in parentheses, one whose head is larger or bolder than another of its chord, and a finger in a circle are read', () => {
  const head = (attributes: string) =>
    `<notehead ${attributes}>normal</notehead>`
  const note = (step: string, after: string, type = '<type>') =>
    quarter(step, after).replace('<type>', type)
  const inChord = (written: string) =>
    written.replace('<note>', '<note><chord/>')
  const cue = '<type size="cue">'
  const { score, report } = importMusicXml(
    document(
      'Piano',
      '<attributes><divisions>4</divisions></attributes>' +
        note('C', head('parentheses="yes"')) +
        inChord(note('E', head('parentheses="no"'))) +
        note('C', '', cue) +
        inChord(note('E', '')) +
        inChord(note('G', '', cue)) +
        note('C', head('font-size="20"')) +
        inChord(note('E', head('font-size="26"'))) +
        note('C', head('font-weight="bold"')) +
        inChord(note('E', '', '<type size="large">')) +
        inChord(note('G', '')),
      '<attributes><divisions>4</divisions></attributes>' +
        note('C', technical('<fingering enclosure="circle">1</fingering>')) +
        note('D', technical('<string>2</string>')) +
        note('E', technical('<fingering>3</fingering>')) +
        // Small notes alone bring out nothing.
        note('F', '', cue),
    ),
    'test',
  )
  const marksOf = (measure: number) =>
    voiceAt(score, { ...FIRST, measure }).events.map(({ notes }) =>
      notes.map(({ step, alter: _, octave: __, ...marks }) => [step, marks]),
    )
  const large = { broughtOut: true }
  assert.deepEqual(marksOf(0), [
    [
      ['C', { inParentheses: true }],
      ['E', {}],
    ],
    [
      ['C', {}],
      ['E', large],
      ['G', {}],
    ],
    [
      ['C', {}],
      ['E', large],
    ],
    [
      ['C', large],
      ['E', large],
      ['G', {}],
    ],
  ])
  assert.deepEqual(marksOf(1), [
    [['C', { finger: 1, fingerCircled: true }]],
    [['D', { finger: 2, fingerCircled: true }]],
    [['E', { finger: 3 }]],
    [['F', {}]],
  ])
  assert.deepEqual(report.items, [
    {
      what: 'Notes in parentheses, now silent',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('an import says how many of a piano’s notes in parentheses are silent and where the first is, each once with what it is tied to, and nothing of a guitar’s', () => {
  const silent = (step: string, ties = '') =>
    quarter(step, ties).replace(
      '</note>',
      '<notehead parentheses="yes">normal</notehead></note>',
    )
  const measures = [
    PLAIN_ATTRIBUTES + FOUR_NOTES,
    silent('C') +
      silent('D', '<notations><tied type="start"/></notations>') +
      silent('D', '<notations><tied type="stop"/></notations>'),
    silent('E'),
  ]
  const said = (name: string) =>
    reported(importMusicXml(document(name, ...measures), 'id'))
  assert.deepEqual(said('Piano'), [
    'changed 3 from measure 1: Notes in parentheses, now silent',
  ])
  assert.deepEqual(said('Guitar'), [])
})

describe('importing slashes', () => {
  const style = (slash: string) =>
    `<attributes><measure-style>${slash}</measure-style></attributes>`
  const onBeats = style('<slash type="start" use-stems="no"/>')
  const stopped = style('<slash type="stop"/>')
  // Each event as 'beat' or 'rhythm' for a slash, 'rest', or its notes, with
  // its length.
  const slashesIn = (score: Score, measure: number, voice = 0) =>
    voiceAt(score, { ...FIRST, measure, voice }).events.map(
      ({ slash, notes, duration }) =>
        `${slash ?? (notes.map(({ step }) => step).join('') || 'rest')} ` +
        `${duration.base}${'.'.repeat(duration.dots)}`,
    )
  const whole =
    '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>'
  const eighth = (step: string) =>
    quarter(step)
      .replace('<duration>4', '<duration>2')
      .replace('quarter', 'eighth')

  test('a stretch of slashes has one on each beat, whatever is written under them, until it stops', () => {
    const { score, report } = importMusicXml(
      document(
        'Piano',
        PLAIN_ATTRIBUTES + onBeats + whole,
        quarter('C') + eighth('D') + eighth('E') + quarter('F') + quarter('G'),
        stopped + FOUR_NOTES,
      ),
      'id',
    )
    const beats = ['beat', 'beat', 'beat', 'beat'].map(
      (one) => `${one} quarter`,
    )
    assert.deepEqual(slashesIn(score, 0), beats)
    assert.deepEqual(slashesIn(score, 1), beats)
    assert.deepEqual(slashesIn(score, 2), [
      'C quarter',
      'D quarter',
      'E quarter',
      'F quarter',
    ])
    assert.deepEqual(report.items, [])
  })

  test('the syllables that no slash on a beat has are reported: those between the beats, and those of a voice under it', () => {
    const sung = (note: string, text: string) =>
      note.replace('</note>', `<lyric><text>${text}</text></lyric></note>`)
    const dottedQuarter = quarter('C')
      .replace('<duration>4', '<duration>6')
      .replace('</type>', '</type><dot/>')
    const imported = importMusicXml(
      document(
        'Piano',
        PLAIN_ATTRIBUTES + FOUR_NOTES,
        onBeats +
          sung(dottedQuarter, 'one') +
          sung(eighth('D'), 'two') +
          sung(quarter('E'), 'three') +
          quarter('F') +
          '<backup><duration>16</duration></backup>' +
          sung(quarter('C', '', '2'), 'four'),
      ),
      'id',
    )
    const { events } = voiceAt(imported.score, { ...FIRST, measure: 1 })
    assert.deepEqual(
      events.map(({ lyrics }) => lyrics?.[0]?.text),
      ['one', undefined, 'three', undefined],
    )
    assert.deepEqual(reported(imported), [
      'dropped 2 from measure 1: Syllables under slashes on the beat',
    ])
  })

  test('a stretch with stems has its notes’ rhythm and rests, and a voice it leaves out keeps its notes', () => {
    const { score } = importMusicXml(
      document(
        'Piano',
        PLAIN_ATTRIBUTES +
          style(
            '<slash type="start" use-stems="yes">' +
              '<except-voice>2</except-voice></slash>',
          ) +
          eighth('B') +
          eighth('B') +
          quarter('B') +
          '<note><rest/><duration>8</duration><voice>1</voice>' +
          '<type>half</type></note>' +
          '<backup><duration>16</duration></backup>' +
          ['C', 'D', 'E', 'F'].map((step) => quarter(step, '', '2')).join(''),
      ),
      'id',
    )
    assert.deepEqual(slashesIn(score, 0), [
      'rhythm eighth',
      'rhythm eighth',
      'rhythm quarter',
      'rest half',
    ])
    assert.deepEqual(slashesIn(score, 0, 1), [
      'C quarter',
      'D quarter',
      'E quarter',
      'F quarter',
    ])
  })

  test('a note with a slash for its head is one, on its beat where it has no stem, and a chord of them is one slash', () => {
    const head = '<notehead>slash</notehead>'
    const chord = quarter('G', head).replace('<note>', '<note><chord/>')
    const { score, report } = importMusicXml(
      document(
        'Piano',
        PLAIN_ATTRIBUTES +
          quarter('B', `<stem>none</stem>${head}`) +
          quarter('B', `<stem>up</stem>${head}`) +
          quarter('E', head) +
          chord +
          quarter('C'),
      ),
      'id',
    )
    assert.deepEqual(slashesIn(score, 0), [
      'beat quarter',
      'rhythm quarter',
      'rhythm quarter',
      'C quarter',
    ])
    assert.deepEqual(report.items, [])
  })
})
