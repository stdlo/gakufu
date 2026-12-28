import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  guitarStudy,
  newScore,
  odeToJoy,
  scoreFromFile,
  ScoreFileError,
  scoreToFile,
  setLyric,
  setMeasureMeta,
  toggleSlur,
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
    score: { ...odeToJoy(), schemaVersion: 2 },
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
