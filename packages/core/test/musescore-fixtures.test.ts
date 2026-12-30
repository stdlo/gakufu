// The MuseScore importer against MuseScore itself: every file in
// fixtures/musescore must give the score that importing MuseScore's own
// MusicXML export of the same file gives.

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { describe, test } from 'node:test'
import {
  importMuseScore,
  importMusicXml,
  printedLines,
  readMscz,
  readMxl,
  type Score,
  type Beam,
} from '../src/index.ts'

const FIXTURES = new URL('../../../fixtures/musescore/', import.meta.url)

function importFixture(file: string) {
  const bytes = readFileSync(new URL(file, FIXTURES))
  return importMuseScore(
    extname(file) === '.mscz' ? readMscz(bytes) : { mscx: bytes.toString() },
    'test',
  )
}

function importExport(file: string) {
  const name = file.replace(/\.msc[xz]$/, '.mxl')
  return importMusicXml(readMxl(readFileSync(new URL(name, FIXTURES))), 'test')
}

type Difference = { at: string; file: unknown; musicXml: unknown }

// Every place where two scores differ, down to single values.
function differences(file: unknown, musicXml: unknown, at = ''): Difference[] {
  if (!isObject(file) || !isObject(musicXml)) {
    return Object.is(file, musicXml) ? [] : [{ at, file, musicXml }]
  }
  const names = new Set([...Object.keys(file), ...Object.keys(musicXml)])
  return [...names].flatMap((name) =>
    differences(file[name], musicXml[name], at ? `${at}.${name}` : name),
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function withoutLines(score: Score): Score {
  return {
    ...score,
    measures: score.measures.map(({ starts: _, ...meta }) => meta),
  }
}

const TRILL_ENDING = [
  change('parts.0.staves.0.measures.17.voices.0.events.1.grace', {
    file: undefined,
    musicXml: {
      pitches: [
        { step: 'A', alter: 1, octave: 4 },
        { step: 'B', alter: 0, octave: 4 },
      ],
    },
  }),
]

// "poco cresc." stands during a dotted quarter, and goes to the note after
// it. MuseScore counts its place in the MusicXML back from the measure's
// end, which lands it on the second eighth.
const POCO_CRESC = [
  change('parts.0.staves.0.measures.3.voices.0.events.1.words', {
    file: undefined,
    musicXml: 'poco cresc.',
  }),
  change('parts.0.staves.0.measures.3.voices.0.events.1.wordsBelow', {
    file: undefined,
    musicXml: true,
  }),
  change('parts.0.staves.0.measures.3.voices.0.events.5.words', {
    file: 'poco cresc.',
    musicXml: undefined,
  }),
  change('parts.0.staves.0.measures.3.voices.0.events.5.wordsBelow', {
    file: true,
    musicXml: undefined,
  }),
]

// Where the two are not the same, and why, by a file's name, or by its
// folder and name where only one folder's file differs. What the MuseScore
// file gives is right in each but the last.
const KNOWN: Record<string, Difference[]> = {
  // MuseScore's kind of chord for a 7sus4 or a 69 is a plainer one with
  // notes added, which makes another name.
  'chord-names': [
    change('parts.0.staves.0.measures.5.voices.0.events.2.chordSymbol', {
      file: 'C69',
      musicXml: 'C6add9',
    }),
    change('parts.0.staves.0.measures.5.voices.0.events.3.chordSymbol', {
      file: 'C7sus4',
      musicXml: 'Csus4add7',
    }),
  ],
  // Two small notes end a trill, after its note. MuseScore keeps them with
  // that note, where the model has no place for them and the report says
  // so. In the MusicXML nothing says they follow it, so they are read as
  // leading to the next note.
  'version-3/puget-adieu-cousine': TRILL_ENDING,
  'version-4/puget-adieu-cousine': TRILL_ENDING,
  // A trilled note has a natural in brackets before it. MuseScore 4 writes
  // the same sign over the trill in the MusicXML of a version 3 file, which
  // has none there.
  'version-3/kralik-einleitung': [
    change('parts.0.staves.1.measures.113.voices.0.events.0.ornament.alter', {
      file: undefined,
      musicXml: 0,
    }),
  ],
  // An fp stands a little after the start of a whole note, where no note
  // starts and the report says it has none. The MusicXML gives it an
  // offset far past the measure's start, which lands it on that note.
  'version-4/21d-Chords-SchubertStabatMater': [
    change('parts.0.staves.0.measures.0.voices.0.events.0.dynamic', {
      file: undefined,
      musicXml: 'fp',
    }),
  ],
  // The name of an Italian sixth chord is left out of the MusicXML.
  '71b-Chordnames-Kinds': [
    change('parts.0.staves.0.measures.2.voices.0.events.3.chordSymbol', {
      file: 'CItalian',
      musicXml: 'C',
    }),
  ],
  // The text of a frame after the music is left out of the MusicXML.
  'downloaded/zumsteeg-sehnsucht': [
    change('textBelow', {
      file: [
        '(*)',
        'Guitar notation (c.1817) in',
        'the original Simrock edition',
        'for measures 17, 21 and 29:',
        'the lower two notes of the',
        'chord are played together,',
        'and the upper three or four',
        'notes are arpeggiated.',
      ].join('\n'),
      musicXml: undefined,
    }),
  ],
  // The strings of a guitar without tablature are left out of the MusicXML.
  'guitar-in-drop-d': [change('parts.0.tuning.0', { file: 38, musicXml: 40 })],
  // The MusicXML gives the transposition of a new instrument after its key,
  // and leaves it out for one that does not transpose, so the flute's notes
  // and the keys are read as if they were still the clarinet's.
  'instrument-change': [
    change(`${lateNotes(2, 0)}.step`, { file: 'C', musicXml: 'A' }),
    change(`${lateNotes(2, 0)}.octave`, { file: 4, musicXml: 3 }),
    change(`${lateNotes(2, 1)}.step`, { file: 'D', musicXml: 'B' }),
    change(`${lateNotes(2, 1)}.octave`, { file: 4, musicXml: 3 }),
    change(`${lateNotes(3, 0)}.step`, { file: 'F', musicXml: 'D' }),
    change(`${lateNotes(3, 1)}.step`, { file: 'G', musicXml: 'E' }),
    change('measures.1.key.fifths', { file: 0, musicXml: -5 }),
    change('measures.2.key.fifths', { file: 0, musicXml: 3 }),
    change('measures.3.key.fifths', { file: 1, musicXml: 4 }),
  ],
  // The word Fine is plain text at the end of the last measure in the
  // files saved by MuseScore 4, and its MusicXML leaves that text out.
  'version-4/quilter-interlude': [
    change('measures.5.fine', { file: true, musicXml: undefined }),
  ],
  'version-4/quilter-prelude': [
    ...POCO_CRESC,
    change('measures.9.fine', { file: true, musicXml: undefined }),
  ],
  'version-3/quilter-prelude': POCO_CRESC,
  // MuseScore ends each run of a text in several styles with a line break in
  // the MusicXML, which reads as a space the text does not have.
  'downloaded/puget-adieu-cousine': [
    change('parts.0.staves.0.measures.32.voices.0.events.0.words', {
      file: '1er Couplet Verse 1',
      musicXml: '1 er Couplet Verse 1',
    }),
  ],
  // Measures that are not as long as their time signature says: some written
  // so, and those that a repeat cuts in two. The MusicXML says which of their
  // notes are under a beam, and the MuseScore file leaves that to the program
  // that draws them.
  signs: [
    beams([0, 0, 3, 0], []),
    beams([0, 0, 4, 0], [{ from: 0, to: 6720 }]),
    beams([0, 1, 3, 0], []),
    beams([0, 1, 4, 0], []),
  ],
  'hensel-bitte': [
    beams([0, 0, 1, 0], []),
    beams([0, 0, 18, 0], []),
    beams([1, 0, 1, 0], []),
    beams([1, 0, 18, 0], []),
    beams([1, 1, 1, 0], [{ from: 0, to: 10080 }]),
    beams([1, 1, 18, 0], [{ from: 0, to: 10080 }]),
  ],
  'zumsteeg-sehnsucht': [beams([0, 0, 13, 0], []), beams([1, 0, 13, 0], [])],
  '11h-TimeSignatures-SenzaMisura': [
    beams([0, 0, 1, 0], []),
    beams([0, 0, 2, 0], [{ from: 0, to: 13440 }]),
    beams([0, 0, 2, 1], [{ from: 0, to: 13440 }]),
    beams([0, 1, 1, 0], []),
    beams([0, 1, 2, 0], []),
  ],
  // This dynamic stands between two notes at the end of a measure, where the
  // model has no place for it, and the report says so. MuseScore rounds its
  // place in the MusicXML to the start of the measure.
  '43e-Multistaff-ClefDynamics': [
    change('parts.0.staves.0.measures.0.voices.0.events.0.dynamic', {
      file: undefined,
      musicXml: 'p',
    }),
  ],
}

function change(at: string, values: Omit<Difference, 'at'>): Difference {
  return { at, ...values }
}

// The beams of a voice that only the MusicXML has, by its part, its staff, its
// measure, and its place there.
function beams(
  [part, staff, measure, voice]: [number, number, number, number],
  musicXml: Beam[],
): Difference {
  const at =
    `parts.${part}.staves.${staff}.measures.${measure}.` +
    `voices.${voice}.beams`
  return change(at, { file: undefined, musicXml })
}

function lateNotes(measure: number, event: number): string {
  return `parts.0.staves.0.measures.${measure}.voices.0.events.${event}.notes.0`
}

for (const folder of ['version-3', 'version-4', 'downloaded']) {
  describe(`${folder} files are the score MuseScore exports`, () => {
    const files = readdirSync(new URL(folder, FIXTURES)).filter((name) =>
      /\.msc[xz]$/.test(name),
    )
    for (const name of files) {
      const file = `${folder}/${name}`
      const title = basename(file, extname(file))
      test(title, () => {
        const { score, report } = importFixture(file)
        const exported = importExport(file).score
        assert.deepEqual(
          differences(withoutLines(score), withoutLines(exported)),
          KNOWN[`${folder}/${title}`] ?? KNOWN[title] ?? [],
        )
        // The MusicXML says where every line starts, also those that
        // MuseScore broke by itself, which the file does not.
        const starts = printedLines(exported)
        assert.deepEqual(
          printedLines(score).filter((start) => !starts.includes(start)),
          [],
        )
        // The report calls things by what they are, and never by a MusicXML
        // name, which the file doesn't have.
        assert.deepEqual(
          report.items.filter(({ what }) => what.startsWith('MusicXML “')),
          [],
        )
      })
    }
  })
}

test('a break in a MuseScore file starts a line after it', () => {
  const { score } = importFixture('downloaded/hensel-bitte.mscx')
  assert.deepEqual(printedLines(score), [5, 9, 14])
})

test('the octave lines of a MuseScore file are read as its own MusicXML export has them', () => {
  const lines = ({ score }: ReturnType<typeof importFixture>) =>
    score.parts.flatMap((part) =>
      part.staves.flatMap((staff) =>
        (staff.octaveLines ?? []).map(
          ({ kind, from, to }) =>
            `${kind} ${from.measure}:${from.tick}-${to.measure}:${to.tick}`,
        ),
      ),
    )
  const file = 'version-4/33d-Spanners-OctaveShifts.mscz'
  const expected = [
    '15ma 0:3360-0:10080',
    '15mb 0:10080-0:16800',
    '8va 0:16800-0:23520',
    '8vb 0:23520-1:0',
  ]
  assert.deepEqual(lines(importFixture(file)), expected)
  assert.deepEqual(lines(importExport(file)), expected)
})
