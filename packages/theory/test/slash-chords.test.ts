import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  midiNumber,
  newScore,
  performScore,
  writeEvents,
  type Event,
  type Instrument,
  type Score,
} from '@gakufu/core'
import { withSlashChords } from '../src/slashChords.ts'

const START = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }

// A slash of a quarter note under a chord's name, or under none.
function slash(chordSymbol?: string): Event {
  return {
    duration: { base: 'quarter', dots: 0 },
    notes: [],
    slash: 'rhythm',
    ...(chordSymbol && { chordSymbol }),
  }
}

function scoreOf(instrument: Instrument, events: Event[]): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  return writeEvents(empty, START, events).score
}

// The MIDI numbers each event of the first voice is played as.
function played(score: Score, measure = 0): number[][] {
  const { parts } = withSlashChords(score)
  const voice = parts[0]?.staves[0]?.measures[measure]?.voices[0]
  return (voice?.events ?? []).map(({ notes }) => notes.map(midiNumber))
}

test('a slash on a guitar is the open shape of the chord named over it', () => {
  // 3 2 0 0 0 3 and x 3 2 0 1 0, from the lowest string up.
  assert.deepEqual(played(scoreOf('guitar', [slash('G'), slash('C')])), [
    [43, 47, 50, 55, 59, 67],
    [48, 52, 55, 60, 64],
    [],
  ])
})

test('a slash on a piano is a close chord, of the last name before it, in the measure before too', () => {
  const g = [67, 71, 74]
  const score = scoreOf('piano', [
    slash('C'),
    slash(),
    slash('Am'),
    slash('G'),
    slash(),
  ])
  assert.deepEqual(played(score), [[60, 64, 67], [60, 64, 67], [69, 72, 76], g])
  assert.deepEqual(played(score, 1)[0], g)
})

test('a slash with no chord named yet, under “N.C.”, or under a name that is no chord is silent', () => {
  const score = scoreOf('piano', [slash(), slash('N.C.'), slash('verse')])
  assert.deepEqual(played(score), [[], [], [], []])
})

test('a slash tied to the next is struck once and held through both', () => {
  const score = scoreOf('piano', [{ ...slash('C'), slashTied: true }, slash()])
  const heard = performScore(withSlashChords(score)).notes.map(
    ({ midi, start, length }) => [midi, start, length],
  )
  assert.deepEqual(heard, [
    [60, 0, 1],
    [64, 0, 1],
    [67, 0, 1],
  ])
})
