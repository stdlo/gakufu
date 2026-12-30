// What the MuseScore importer takes and refuses. That it reads notes and
// marks as MuseScore does is tested in musescore-fixtures.test.ts.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import {
  eventAt,
  exportMusicXml,
  importMuseScore,
  importMusicXml,
  isMscz,
  performScore,
  readMscz,
  scoreFromFile,
  scoreToFile,
  writeMxl,
  type ImportReport,
  type Pitch,
} from '../src/index.ts'

const FIXTURES = new URL('../../../fixtures/musescore/', import.meta.url)

function mscx(version: string, inside = '', page = ''): string {
  return `<museScore version="${version}"><Score>${inside}
    <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
    <Staff id="1">${page}<Measure><voice>
      <Chord><durationType>whole</durationType>
        <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>
    </voice></Measure></Staff></Score></museScore>`
}

function lines(report: ImportReport): string[] {
  return report.items.map(
    ({ outcome, count, firstMeasure, what }) =>
      `${outcome} ${count} from measure ${firstMeasure}: ${what}`,
  )
}

describe('an .mscz file', () => {
  test('is told from an .mxl file by what it holds', () => {
    assert.equal(isMscz(zipSync({ 'song.mscx': strToU8('') })), true)
    assert.equal(isMscz(writeMxl('<score-partwise/>')), false)
    assert.equal(isMscz(strToU8('PK, but no archive')), false)
  })

  test('gives its score and style, and not a part taken out of it', () => {
    const archive = zipSync({
      'Excerpts/Flute/Flute.mscx': strToU8('<part/>'),
      'score_style.mss': strToU8('<style/>'),
      'song.mscx': strToU8('<楽譜/>'),
    })
    assert.deepEqual(readMscz(archive), { mscx: '<楽譜/>', style: '<style/>' })
  })

  test('that would unzip to more than memory holds is refused', () => {
    const archive = zipSync({ 'song.mscx': strToU8('<a/>') }, { level: 0 })
    // The record of the archive's directory starts with these four bytes, and
    // has the size of the file unzipped at byte 24.
    const directory = new DataView(archive.buffer, archive.byteOffset)
    for (let at = 0; at < archive.length - 28; at += 1) {
      if (directory.getUint32(at) === 0x504b0102) {
        directory.setUint32(at + 24, 4_000_000_000, true)
      }
    }
    assert.throws(() => readMscz(archive), {
      message: 'The score in the .mscz file is too large.',
    })
  })
})

test('a verse past the 20th is left out and reported', () => {
  const sung = mscx('4.20').replace(
    '<Note>',
    '<Lyrics><no>19</no><text>last</text></Lyrics>' +
      '<Lyrics><no>20</no><text>over</text></Lyrics><Note>',
  )
  const { score, report } = importMuseScore({ mscx: sung }, 'test')
  const first = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  assert.deepEqual(eventAt(score, first).lyrics, [{ verse: 20, text: 'last' }])
  assert.ok(lines(report).includes('dropped 1 from measure 0: Verses past 20'))
})

describe('a file that can’t be read is refused with what to do', () => {
  for (const [what, text, message] of [
    [
      'saved by MuseScore 2',
      mscx('2.06'),
      'Saved by MuseScore 2: too old. Save it in MuseScore 3 or 4.',
    ],
    [
      'saved by a MuseScore still to come',
      mscx('5.00'),
      'Saved by MuseScore 5: too new. Export MusicXML from it.',
    ],
    ['that is no score', '<museScore/>', 'The file is not a MuseScore score.'],
    [
      'with no measures',
      '<museScore version="4.70"><Score/></museScore>',
      'The MuseScore file has no measures.',
    ],
  ] as const) {
    test(what, () => {
      assert.throws(() => importMuseScore({ mscx: text }, 'test'), { message })
    })
  }
})

test('a score with no properties has the title and composer on its page', () => {
  const page = `<VBox>
    <Text><style>title</style><text>The <i>Old</i> Song</text></Text>
    <Text><style>composer</style><text>Anon.</text></Text></VBox>`
  const { score } = importMuseScore(
    { mscx: mscx('4.70', '<metaTag name="workTitle"></metaTag>', page) },
    'test',
  )
  assert.equal(score.title, 'The Old Song')
  assert.equal(score.composer, 'Anon.')
})

test('the report lists every kind of mark that was left out', () => {
  const importReport = (name: string) =>
    importMuseScore(
      readMscz(readFileSync(new URL(`version-4/${name}.mscz`, FIXTURES))),
      'test',
    ).report
  assert.deepEqual(lines(importReport('signs')), [
    'dropped 1 from measure 10: Chord diagrams',
    'dropped 1 from measure 2: Falls, scoops, and other slides off a note',
    'changed 3 from measure 3: Notes in 9:4 tuplets, now plain notes',
    'changed 3 from measure 3: Notes whose length disagreed with their value: value kept',
    'changed 4 from measure 4: Values past a whole or a 64th, or with three dots, rewritten',
    'dropped 1 from measure 7: Barlines inside a measure',
    'dropped 1 from measure 7: Double, dashed, and other special barlines',
  ])
  assert.deepEqual(lines(importReport('newer-marks')), [
    'dropped 1 from measure 0: Dashed lines',
    'dropped 1 from measure 1: Ties that let a note ring on',
  ])
  assert.deepEqual(lines(importReport('capo')), [
    'dropped 1 from measure 0: Capos (the notes keep their pitch)',
  ])
})

function wholeNote(pitch: number, tpc: number, marks: string): string {
  return `<Chord><durationType>whole</durationType>
    <Note>${marks}<pitch>${pitch}</pitch><tpc>${tpc}</tpc></Note></Chord>`
}

function fingering(text: string, more = ''): string {
  return `<Fingering>${more}<text>${text}</text></Fingering>`
}

test("a piano's fingerings are kept, with the side one is given", () => {
  const upper = wholeNote(
    72,
    14,
    fingering('3', '<placement>below</placement>'),
  )
  const lower = wholeNote(48, 14, fingering('5'))
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><Staff/><trackName>Piano</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>${upper}</voice></Measure></Staff>
        <Staff id="2"><Measure><voice>${lower}</voice></Measure></Staff>
        </Score></museScore>`,
    },
    'test',
  )
  const notes = score.parts[0]?.staves.map(
    (staff) => staff.measures[0]?.voices[0]?.events[0]?.notes,
  )
  assert.deepEqual(notes, [
    [{ step: 'C', octave: 5, alter: 0, finger: 3, fingerSide: 'below' }],
    [{ step: 'C', octave: 3, alter: 0, finger: 5 }],
  ])
  assert.deepEqual(lines(report), [])
})

test('a part with one staff and a keyboard for its instrument is a piano part', () => {
  const importPart = (instrument: string) =>
    importMuseScore(
      {
        mscx: `<museScore version="4.70"><Score>
          <Part><Staff/><trackName>Study</trackName>
            <Instrument><instrumentId>${instrument}</instrumentId></Instrument>
          </Part>
          <Staff id="1"><Measure><voice>${wholeNote(72, 14, fingering('3'))}
          </voice></Measure></Staff></Score></museScore>`,
      },
      'test',
    )
  const piano = importPart('keyboard.piano')
  const [part] = piano.score.parts
  assert.equal(part?.instrument, 'piano')
  assert.deepEqual(
    part.staves.map(({ measures }) => measures[0]?.voices[0]?.events[0]?.notes),
    [[{ step: 'C', octave: 5, alter: 0, finger: 3 }]],
  )
  assert.deepEqual(lines(piano.report), [
    'changed 1 from measure 0: The part Study, now a piano part',
  ])

  const flute = importPart('wind.flutes.flute')
  assert.equal(flute.score.parts[0]?.instrument, 'recorder')
  assert.equal(flute.score.parts[0].staves.length, 1)
})

test("a guitar's fretting and plucking fingers are kept, and its string numbers reported", () => {
  const marks =
    fingering('1') +
    fingering('i', '<style>guitar_fingering_rh</style>') +
    fingering('2', '<style>string_number</style>')
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Guitar</trackName><Instrument>
          <instrumentId>pluck.guitar.acoustic</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>${wholeNote(64, 18, marks)}</voice>
        </Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const [note] =
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.notes ?? []
  assert.equal(note?.finger, 1)
  assert.equal(note?.pluck, 'i')
  assert.deepEqual(lines(report), ['dropped 1 from measure 0: String numbers'])
})

test('a fermata goes on the note after it, and one with no note after it is reported', () => {
  const fermata = '<Fermata><subtype>fermataAbove</subtype></Fermata>'
  const held = fermata + wholeNote(72, 14, '') + fermata
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>${held}</voice></Measure></Staff>
        </Score></museScore>`,
    },
    'test',
  )
  const [event] =
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.equal(event?.fermata, true)
  assert.deepEqual(lines(report), [
    'dropped 1 from measure 0: Fermatas on a barline',
  ])
})

test('a trill, a mordent, and a turn are kept, and a trill written as a line is a trill with its line and its accidental', () => {
  const chord = (marks: string) =>
    `<Chord><durationType>quarter</durationType>${marks}
      <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>`
  const ornament = (subtype: string) =>
    `<Ornament><subtype>${subtype}</subtype></Ornament>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>
          ${chord(ornament('ornamentTrill'))}
          ${chord('<Articulation><subtype>ornamentMordent</subtype></Articulation>')}
          ${chord(ornament('ornamentTurnInverted'))}
          <Spanner type="Trill"><Trill><subtype>trill</subtype>
            <Ornament><Accidental><subtype>accidentalFlat</subtype>
              <placement>above</placement></Accidental>
              <subtype>ornamentTrill</subtype></Ornament></Trill>
            <next><location><fractions>1/4</fractions></location></next>
          </Spanner>
          ${chord('')}
          <Spanner type="Trill">
            <prev><location><fractions>-1/4</fractions></location></prev>
          </Spanner>
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ ornament: read }) => read),
    [
      { kind: 'trill' },
      { kind: 'mordent' },
      { kind: 'invertedTurn' },
      { kind: 'trill', alter: -1, line: true },
    ],
  )
  assert.deepEqual(lines(report), [])
})

test('an arpeggio, a tremolo, a tremolo between two chords, and a glissando are read, and an arpeggio drawn past its voice is the chord’s under it too', () => {
  const chord = (marks: string, noteMarks = '') =>
    `<Chord><durationType>quarter</durationType>${marks}
      <Note><pitch>72</pitch><tpc>14</tpc>${noteMarks}</Note></Chord>`
  const half = (marks: string) =>
    `<Chord><durationType>half</durationType><duration>1/4</duration>${marks}
      <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><Staff/><trackName>Piano</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>
          ${chord('<Arpeggio><subtype>0</subtype><span>5</span></Arpeggio>')}
          ${chord('<TremoloSingleChord><subtype>r16</subtype></TremoloSingleChord>')}
          ${half('<TremoloTwoChord><subtype>c32</subtype></TremoloTwoChord>')}
          ${half('')}
        </voice></Measure><Measure><voice>
          ${chord('<Arpeggio><subtype>2</subtype></Arpeggio>')}
          ${chord(
            '',
            `<Spanner type="Glissando"><Glissando><subtype>1</subtype></Glissando>
              <next><location><fractions>1/4</fractions></location></next>
            </Spanner>`,
          )}
          ${chord(
            '',
            `<Spanner type="Glissando">
              <prev><location><fractions>-1/4</fractions></location></prev>
            </Spanner>`,
          )}
          ${chord('')}
        </voice></Measure></Staff>
        <Staff id="2"><Measure><voice>
          ${chord('')}${chord('')}${chord('')}${chord('')}
        </voice></Measure><Measure><voice>
          ${chord('')}${chord('')}${chord('')}${chord('')}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const marks = (staff: number) =>
    [0, 1].map((measure) =>
      score.parts[0]?.staves[staff]?.measures[measure]?.voices[0]?.events.map(
        ({ arpeggio, tremolo, tremoloToNext, glissando }) =>
          arpeggio ?? tremolo ?? tremoloToNext ?? glissando ?? '',
      ),
    )
  assert.deepEqual(marks(0), [
    ['up', 2, 3, ''],
    ['down', 'wavy', '', ''],
  ])
  assert.deepEqual(marks(1), [
    ['up', '', '', ''],
    ['', '', '', ''],
  ])
  assert.deepEqual(lines(report), [])
})

test('a breath mark and a caesura are the note’s they stand after, and sfz and a staccatissimo are kept', () => {
  const chord = (marks = '') =>
    `<Chord><durationType>quarter</durationType>${marks}
      <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>`
  const breath = (symbol: string) =>
    `<Breath><symbol>${symbol}</symbol></Breath>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>
          <Dynamic><subtype>sfz</subtype><velocity>112</velocity></Dynamic>
          ${chord()}
          ${breath('breathMarkComma')}
          ${chord('<Articulation><subtype>articStaccatissimoAbove</subtype></Articulation>')}
          ${chord()}
          ${chord()}
          ${breath('caesura')}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ dynamic, articulations, breakAfter }) => [
      dynamic,
      articulations,
      breakAfter,
    ]),
    [
      ['sfz', undefined, 'breath'],
      [undefined, ['staccatissimo'], undefined],
      [undefined, undefined, undefined],
      [undefined, undefined, 'caesura'],
    ],
  )
  assert.deepEqual(lines(report), [])
})

test('staff text is words over its note, expression is words under it, and a rehearsal mark is its measure’s', () => {
  const chord = `<Chord><durationType>quarter</durationType>
    <Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>
          <RehearsalMark><text>A</text></RehearsalMark>
          <StaffText><text>pizz.</text></StaffText>
          ${chord}
          <Expression><text><i>dolce</i></text></Expression>
          ${chord}
          <StaffText><style>expression</style><text>legato</text></StaffText>
          ${chord}
          ${chord}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ words, wordsBelow }) => [words, wordsBelow]),
    [
      ['pizz.', undefined],
      ['dolce', true],
      ['legato', true],
      [undefined, undefined],
    ],
  )
  assert.equal(score.measures[0]?.rehearsal, 'A')
  assert.deepEqual(lines(report), [])
})

test('a guitar’s hammer-on and pull-off over a group of notes, its slide under a slur, and its slides into notes and off them, are read', () => {
  const spanner = (type: string, side: 'next' | 'prev', fractions: string) =>
    `<Spanner type="${type}">${side === 'next' ? `<${type}/>` : ''}
      <${side}><location><fractions>${fractions}</fractions></location></${side}>
    </Spanner>`
  const note = (pitch: number, tpc: number, onChord = '', onNote = '') =>
    `<Chord><durationType>quarter</durationType>${onChord}
      <Note><pitch>${pitch}</pitch><tpc>${tpc}</tpc>${onNote}</Note></Chord>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Guitar</trackName>
          <Instrument id="guitar-steel"><instrumentId>pluck.guitar.acoustic</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>
          ${note(60, 14, spanner('HammerOnPullOff', 'next', '1/2'))}
          ${note(62, 16)}
          ${note(60, 14, spanner('HammerOnPullOff', 'prev', '-1/2'))}
          ${note(62, 16)}
        </voice></Measure><Measure><voice>
          ${note(60, 14, spanner('Slur', 'next', '1/4'), spanner('Glissando', 'next', '1/4'))}
          ${note(62, 16, spanner('Slur', 'prev', '-1/4'), spanner('Glissando', 'prev', '-1/4'))}
          ${note(60, 14, '', spanner('Glissando', 'next', '1/4'))}
          ${note(62, 16, '', spanner('Glissando', 'prev', '-1/4'))}
        </voice></Measure><Measure><voice>
          ${[4, 3, 2, 1].map((line) => note(62, 16, `<ChordLine><subtype>${line}</subtype><straight>1</straight></ChordLine>`)).join('')}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  assert.deepEqual(
    [0, 1].map((measure) =>
      score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events.map(
        ({ notes, glissando }) => notes[0]?.legato ?? glissando ?? '',
      ),
    ),
    [
      ['hammerOn', 'pullOff', '', ''],
      ['slide', '', 'straight', ''],
    ],
  )
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[2]?.voices[0]?.events.map(
      ({ notes }) => [notes[0]?.slideIn, notes[0]?.slideOut],
    ),
    [
      ['up', undefined],
      ['down', undefined],
      [undefined, 'up'],
      [undefined, 'down'],
    ],
  )
  assert.deepEqual(lines(report), [])
})

test('a guitar’s bends are read from the points of a curve and from a line to a higher note, and one down to a note is left out', () => {
  const curve = (...points: [number, number][]) =>
    `<Bend>${points.map(([time, pitch]) => `<point time="${time}" pitch="${pitch}" vibrato="0"/>`).join('')}</Bend>`
  const line = (kind: number) =>
    `<Spanner type="GuitarBend">
      <GuitarBend><guitarBendType>${kind}</guitarBendType></GuitarBend>
      <next><location><fractions>1/4</fractions></location></next></Spanner>`
  const note = (pitch: number, tpc: number, marks = '') =>
    `<Chord><durationType>quarter</durationType>
      <Note><pitch>${pitch}</pitch><tpc>${tpc}</tpc>${marks}</Note></Chord>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Guitar</trackName>
          <Instrument id="guitar-steel"><instrumentId>pluck.guitar.acoustic</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>
          ${note(62, 16, curve([0, 0], [15, 100], [60, 100]))}
          ${note(62, 16, curve([0, 0], [10, 50], [20, 50], [30, 0], [60, 0]))}
          ${note(62, 16, curve([0, 100], [60, 100]))}
          ${note(62, 16, line(3))}
        </voice></Measure><Measure><voice>
          ${note(62, 16)}${note(62, 16)}${note(62, 16)}${note(62, 16, line(0))}
        </voice></Measure><Measure><voice>
          ${note(64, 18, line(0))}${note(62, 16)}${note(62, 16)}${note(62, 16)}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures.map(({ voices }) =>
      voices[0]?.events.map(({ notes }) => notes[0]?.bend),
    ),
    [
      [
        { by: 2 },
        { by: 1, released: true },
        { by: 2, before: true },
        { by: 0.5 },
      ],
      [undefined, undefined, undefined, { by: 2 }],
      [undefined, undefined, undefined, undefined],
    ],
  )
  assert.deepEqual(lines(report), [
    'changed 1 from measure 1: Notes that a bend goes up to, now plucked again',
    'dropped 1 from measure 2: Bends from a small note, down to a note, and by a bar',
  ])
})

test('a MuseScore file with the marks past the first books is a score that can be saved, exported, and played with all of them', () => {
  const quarter = (marks = '', noteMarks = '', small = false) =>
    `<Chord>${small ? '' : '<durationType>quarter</durationType>'}${marks}
      <Note><pitch>72</pitch><tpc>14</tpc>${noteMarks}</Note></Chord>`
  const small = (kind: string) =>
    quarter(`<${kind}/><durationType>eighth</durationType>`, '', true)
  const dynamic = (letters: string) =>
    `<Dynamic><subtype>${letters}</subtype></Dynamic>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.70"><Score>
        <Part><Staff/><trackName>Recorder</trackName><Instrument/></Part>
        <Staff id="1"><Measure><voice>
          ${dynamic('ppp')}
          ${small('acciaccatura')}${quarter()}
          ${dynamic('fff')}
          ${small('appoggiatura')}${quarter()}
          ${dynamic('fp')}
          ${quarter('<Ornament><subtype>ornamentShortTrill</subtype></Ornament>')}
          ${dynamic('rfz')}
          ${quarter('<TremoloSingleChord><subtype>r8</subtype></TremoloSingleChord>')}
        </voice></Measure><Measure><voice>
          ${quarter(
            '',
            `<Spanner type="Glissando"><Glissando><subtype>0</subtype></Glissando>
              <next><location><fractions>1/4</fractions></location></next>
            </Spanner>`,
          )}
          <StaffText><text>8va</text></StaffText>
          ${quarter()}
          <StaffText><text>loco</text></StaffText>
          ${quarter()}
          <StaffText><text>flutter</text></StaffText>
          ${quarter()}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const staff = score.parts[0]?.staves[0]
  const events = staff?.measures.map(({ voices }) =>
    voices[0]?.events.map(({ duration: _, notes, ...marks }) => ({
      octave: notes[0]?.octave,
      ...marks,
    })),
  )
  const c5: Pitch = { step: 'C', alter: 0, octave: 5 }
  assert.deepEqual(events, [
    [
      { octave: 5, dynamic: 'ppp', grace: { pitches: [c5], slashed: true } },
      { octave: 5, dynamic: 'fff', grace: { pitches: [c5] } },
      { octave: 5, dynamic: 'fp', ornament: { kind: 'invertedMordent' } },
      { octave: 5, dynamic: 'rfz', tremolo: 1 },
    ],
    [
      { octave: 5, glissando: 'straight' },
      { octave: 6 },
      { octave: 5 },
      { octave: 5, words: 'flutter' },
    ],
  ])
  assert.equal(staff?.octaveLines?.[0]?.kind, '8va')
  assert.deepEqual(lines(report), [])
  assert.deepEqual(scoreFromFile(scoreToFile(score), 'test'), score)
  const again = importMusicXml(exportMusicXml(score), 'test')
  assert.deepEqual(again.score, score)
  assert.deepEqual(lines(again.report), [])
  for (const { length } of performScore(score).notes) assert.ok(length > 0)
})

test('the text of a frame before the music goes over it, and that of one after the last measure under it', () => {
  const frame = (text: string) =>
    `<TBox><Text><style>frame</style><text>${text}</text></Text></TBox>`
  const file = mscx('4.70', '', frame('Hold the chord down.'))
  const end = file.lastIndexOf('</Measure>') + '</Measure>'.length
  const { score } = importMuseScore(
    { mscx: file.slice(0, end) + frame('In all keys.') + file.slice(end) },
    'test',
  )
  assert.equal(score.textAbove, 'Hold the chord down.')
  assert.equal(score.textBelow, 'In all keys.')
  // Any number of frames is read in the time their number asks.
  const start = performance.now()
  importMuseScore({ mscx: mscx('4.70', '', frame('a').repeat(40_000)) }, 'test')
  assert.ok(performance.now() - start < 4000)
})

test('a piano’s note in parentheses, the full-sized note of a chord of small ones, and a number in a circle are read', () => {
  const note = (pitch: number, tpc: number, marks: string) =>
    `<Note><pitch>${pitch}</pitch><tpc>${tpc}</tpc>${marks}</Note>`
  const round =
    '<Symbol><name>noteheadParenthesisLeft</name></Symbol>' +
    '<Symbol><name>noteheadParenthesisRight</name></Symbol>'
  const circled =
    '<Fingering><style>string_number</style><text>4</text></Fingering>'
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.50"><Score>
        <Part><Staff/><trackName>Piano</trackName><Instrument>
          <instrumentId>keyboard.piano</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>
          <Chord><durationType>half</durationType>
            ${note(60, 14, round)}</Chord>
          <Chord><durationType>half</durationType>
            ${note(60, 14, '<small>1</small>')}
            ${note(64, 18, circled)}</Chord>
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ notes }) => notes),
    [
      [{ step: 'C', alter: 0, octave: 4, inParentheses: true }],
      [
        { step: 'C', alter: 0, octave: 4 },
        {
          step: 'E',
          alter: 0,
          octave: 4,
          broughtOut: true,
          finger: 4,
          fingerCircled: true,
        },
      ],
    ],
  )
  assert.deepEqual(
    report.items.map(({ what }) => what),
    ['Notes in parentheses, now silent'],
  )
})

test('a slash for the head of a chord is a slash, on its beat where MuseScore gives it no stem', () => {
  const chord = (stem: string) =>
    `<Chord><durationType>quarter</durationType>${stem}
      <Note><head>slash</head><pitch>71</pitch><tpc>19</tpc>
        <fixed>1</fixed><fixedLine>4</fixedLine></Note></Chord>`
  const { score, report } = importMuseScore(
    {
      mscx: `<museScore version="4.60"><Score>
        <Part><Staff/><trackName>Piano</trackName><Instrument>
          <instrumentId>keyboard.piano</instrumentId></Instrument></Part>
        <Staff id="1"><Measure><voice>
          ${chord('<noStem>1</noStem>')}${chord('<noStem>1</noStem>')}
          ${chord('')}${chord('')}
        </voice></Measure></Staff></Score></museScore>`,
    },
    'test',
  )
  const quarter = { duration: { base: 'quarter', dots: 0 }, notes: [] }
  assert.deepEqual(score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events, [
    { ...quarter, slash: 'beat' },
    { ...quarter, slash: 'beat' },
    { ...quarter, slash: 'rhythm' },
    { ...quarter, slash: 'rhythm' },
  ])
  assert.deepEqual(lines(report), [])
})
