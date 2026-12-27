// MusicXML files that say two things at once about a length or a repeat.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importMusicXml } from '../src/index.ts'

function importMeasure(content: string) {
  return importMusicXml(
    `<score-partwise><part-list><score-part id="P1">
      <part-name>Recorder</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes>
        <divisions>4</divisions>
        <time><beats>2</beats><beat-type>4</beat-type></time>
      </attributes>${content}</measure></part></score-partwise>`,
    'test',
  )
}

function note(duration: number, type: string): string {
  return `<note><pitch><step>C</step><octave>5</octave></pitch>
    <duration>${duration}</duration><type>${type}</type></note>`
}

test('a note shorter than its length is reported, and the measure stays full', () => {
  const { report } = importMeasure(note(4, 'eighth') + note(4, 'quarter'))
  assert.deepEqual(report.items, [
    {
      what: 'Notes whose value and length disagree, now as long as their value',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
    {
      what: 'Empty time in a voice, now rests',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('a length rounded to a whole division is no disagreement', () => {
  // A triplet eighth is 1 1/3 of these divisions.
  const triplet = note(1, 'eighth').replace(
    '</note>',
    `<time-modification><actual-notes>3</actual-notes>
      <normal-notes>2</normal-notes></time-modification></note>`,
  )
  const { score, report } = importMeasure(triplet)
  assert.deepEqual(report.items, [])
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.duration,
    { base: 'eighth', dots: 0, tuplet: { actual: 3, normal: 2 } },
  )
})

test('a repeat to be played once is reported, since it is played twice', () => {
  const { report } = importMeasure(
    `${note(8, 'half')}<barline location="right">
      <repeat direction="backward" times="1"/></barline>`,
  )
  assert.deepEqual(report.items, [
    {
      what: 'Repeats to be played once, now 2 times',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})
