import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACCIDENTAL_TEXT,
  exportTakeMidi,
  importMidi,
  MidiError,
  performScore,
  type Event,
  type Score,
} from '../src/index.ts'
import { readMidi } from '../src/midi/read.ts'

function fromHex(...lines: string[]): Uint8Array {
  return new Uint8Array(Buffer.from(lines.join('').replaceAll(' ', ''), 'hex'))
}

// A file of 96 ticks a quarter from tracks written out in hexadecimal, each
// closed with an end-of-track event.
function fileOf(...tracks: string[][]): Uint8Array {
  const number = (value: number, digits: number) =>
    value.toString(16).padStart(digits, '0')
  return fromHex(
    `4d546864 00000006 0001 ${number(tracks.length, 4)} 0060`,
    ...tracks.map((lines) => {
      const data = [...lines, '00 ff2f00'].join('').replaceAll(' ', '')
      return `4d54726b ${number(data.length / 2, 8)} ${data}`
    }),
  )
}

const FOUR_FOUR = '00 ff5804 04021808'
const C_MAJOR = '00 ff5902 0000'

function describeEvent({ duration, notes }: Event): string {
  const names = notes.map(
    ({ step, alter, octave, tieToNext }) =>
      `${step}${ACCIDENTAL_TEXT[alter]}${octave}${tieToNext ? '~' : ''}`,
  )
  const value = `${duration.base}${'.'.repeat(duration.dots)}`
  const tuplet = duration.tuplet ? ' triplet' : ''
  return `${names.join('+') || 'rest'} ${value}${tuplet}`
}

// What a staff's measures hold, voice by voice.
function written(score: Score, staff = 0, part = 0): string[][][] {
  const measures = score.parts[part]?.staves[staff]?.measures ?? []
  return measures.map(({ voices }) =>
    voices.map(({ events }) => events.map(describeEvent)),
  )
}

function reported(bytes: Uint8Array): string[] {
  return importMidi(bytes, 'score').report.items.map(
    ({ what, outcome, count }) => `${what}: ${outcome} ${count}`,
  )
}

// One track named "Air", at 100 quarters a minute, in three-four and D minor.
// A C and an E are struck with running status and let go by a note-on of no
// speed, and a G after them by a note-off.
const AIR = [
  '4d546864 00000006 0000 0001 0060',
  '4d54726b 00000036',
  '00 ff0303 416972',
  '00 ff5103 0927c0',
  '00 ff5804 03021808',
  '00 ff5902 ff01',
  '00 903c50',
  '00 4050',
  '60 3c00',
  '00 4000',
  '00 904350',
  '8140 804340',
  '00 ff2f00',
]

describe('what a file says is read from its bytes', () => {
  test('notes, running status, long time steps, tempo, time, and key', () => {
    assert.deepEqual(readMidi(fromHex(...AIR)), {
      title: 'Air',
      ticksPerQuarter: 96,
      lines: [
        {
          track: 0,
          channel: 0,
          notes: [
            { start: 0, end: 96, midi: 60 },
            { start: 0, end: 96, midi: 64 },
            { start: 96, end: 288, midi: 67 },
          ],
        },
      ],
      tempos: [{ tick: 0, microseconds: 600_000 }],
      times: [{ tick: 0, beats: 3, beatType: 4 }],
      keys: [{ tick: 0, fifths: -1, mode: 'minor' }],
      remarks: [],
    })
  })

  test('messages that are no notes are passed over, and so are unknown chunks', () => {
    const track = [
      '00 f003 7e09f7',
      '00 ff7f02 0102',
      '00 b04040',
      '00 d020',
      '00 903c50',
      '60 a03c20',
      '00 803c00',
    ]
    const withChunk = fromHex(
      '4d546864 00000006 0001 0001 0060',
      '58585858 00000002 abcd',
      Buffer.from(fileOf(track).subarray(14)).toString('hex'),
    )
    assert.deepEqual(readMidi(withChunk).lines[0]?.notes, [
      { start: 0, end: 96, midi: 60 },
    ])
  })

  test('a track may lack its end-of-track event', () => {
    const track = '00 903c50 60 803c00'
    const bytes = fromHex(
      '4d546864 00000006 0000 0001 0060',
      '4d54726b 00000008',
      track,
    )
    assert.deepEqual(readMidi(bytes).lines[0]?.notes, [
      { start: 0, end: 96, midi: 60 },
    ])
  })

  test('overlapping notes of one key are let go in the order they were struck', () => {
    const track = ['00 903c50', '60 903c50', '30 803c00', '60 803c00']
    assert.deepEqual(readMidi(fileOf(track)).lines[0]?.notes, [
      { start: 0, end: 144, midi: 60 },
      { start: 96, end: 240, midi: 60 },
    ])
  })
})

describe('a file that cannot be a score is refused in words', () => {
  function refusal(bytes: Uint8Array): string {
    try {
      importMidi(bytes, 'score')
    } catch (error) {
      assert.ok(error instanceof MidiError)
      return error.message
    }
    assert.fail('The file was imported')
  }

  test('one cut off anywhere', () => {
    const whole = fromHex(...AIR)
    for (let length = 4; length < whole.length; length += 1) {
      assert.equal(
        refusal(whole.subarray(0, length)),
        'The MIDI file stops too early. It may have been cut off.',
      )
    }
  })

  test('format 2, film frames, and a file with nothing to write', () => {
    assert.match(
      refusal(fromHex('4d546864 00000006 0002 0001 0060')),
      /A format 2 MIDI file/,
    )
    assert.match(
      refusal(fromHex('4d546864 00000006 0001 0001 e728')),
      /film frames, not beats/,
    )
    assert.equal(
      refusal(fileOf(['00 993c50', '60 893c00'])),
      'The MIDI file has no notes that can be written.',
    )
  })

  test('a byte where none can be', () => {
    assert.equal(refusal(fileOf(['00 903c90'])), 'The MIDI file is damaged.')
    assert.equal(refusal(fileOf(['00 3c50'])), 'The MIDI file is damaged.')
    assert.equal(
      refusal(fileOf(['ffffffff7f 903c50'])),
      'The MIDI file is damaged.',
    )
  })

  test('one that would take more measures than a score may have', () => {
    const track = ['00 903c50', '60 803c00', 'ffffff7f 903c50', '60 803c00']
    assert.equal(refusal(fileOf(track)), 'The MIDI file is too long to import.')
  })
})

describe('notes are written where they can be read', () => {
  test('a note over a barline is tied, and gaps are rests', () => {
    // A quarter's rest, a C of four quarters, and an E of one and a half.
    const track = [
      FOUR_FOUR,
      C_MAJOR,
      '60 903c50',
      '8300 803c00',
      '00 904050',
      '8110 804000',
    ]
    const { score, report } = importMidi(fileOf(['00 c04a', ...track]), 'score')
    assert.deepEqual(written(score), [
      [['rest quarter', 'C4~ quarter', 'C4~ half']],
      [
        [
          'C4 quarter',
          'E4~ quarter',
          'E4 eighth',
          'rest eighth',
          'rest quarter',
        ],
      ],
    ])
    assert.deepEqual(report.items, [])
  })

  test('a long note in six-eight shows where the second beat is', () => {
    // A note of four eighths, and one of two.
    const track = [
      '00 ff5804 06032408',
      C_MAJOR,
      '00 c04a',
      '00 903c50',
      '8140 803c00',
      '00 904050',
      '60 804000',
    ]
    assert.deepEqual(written(importMidi(fileOf(track), 'score').score), [
      [['C4~ quarter.', 'C4 eighth', 'E4 quarter']],
    ])
  })

  test('triplets are found, and a long note that ends in one is tied into it', () => {
    // Three triplet eighths, then a note of a quarter and two thirds.
    const track = [
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '00 903c50',
      '20 803c00',
      '00 903e50',
      '20 803e00',
      '00 904050',
      '20 804000',
      '00 904150',
      '8120 804100',
    ]
    assert.deepEqual(written(importMidi(fileOf(track), 'score').score), [
      [
        [
          'C4 eighth triplet',
          'D4 eighth triplet',
          'E4 eighth triplet',
          'F4~ quarter',
          'F4 quarter triplet',
          'rest eighth triplet',
          'rest quarter',
        ],
      ],
    ])
  })

  test('unsteady playing is moved to the nearest place, and the report says how far', () => {
    // Four quarters struck up to 5 ticks of 96 off the beat, and let go early.
    const track = [
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '05 903c50',
      '54 803c00',
      '02 903e50',
      '54 803e00',
      '12 904050',
      '50 804000',
      '0b 904150',
      '5e 804100',
    ]
    const file = fileOf(track)
    assert.deepEqual(written(importMidi(file, 'score').score), [
      [['C4 quarter', 'D4 quarter', 'E4 quarter', 'F4 quarter']],
    ])
    assert.deepEqual(reported(file), [
      'Notes moved to the nearest sixteenth or triplet, up to 5% of a quarter: changed 3',
      'Note lengths, which the file does not give exactly, rounded: changed 4',
    ])
  })

  test('a line held under another is a second voice, the lower one', () => {
    const track = [
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '00 903c50',
      '60 904850',
      '60 804800',
      '00 904a50',
      '8140 804a00',
      '00 803c00',
    ]
    assert.deepEqual(written(importMidi(fileOf(track), 'score').score), [
      [['rest quarter', 'C5 quarter', 'D5 half'], ['C4 whole']],
    ])
  })

  test('a note held under others by a player is as long as it was held', () => {
    const played = exportTakeMidi({
      title: 'Held',
      instrument: 'guitar',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      grid: 'eighth',
      notes: [
        { midi: 48, start: 0, end: 3.93 },
        { midi: 55, start: 1.02, end: 1.95 },
        { midi: 57, start: 2.03, end: 2.94 },
        { midi: 59, start: 2.98, end: 3.9 },
      ],
      tempos: [{ from: 0, tempo: 120 }],
    })
    assert.deepEqual(written(importMidi(played, 'score').score), [
      [
        ['rest quarter', 'G3 quarter', 'A3 quarter', 'B3 quarter'],
        ['C3 whole'],
      ],
    ])
  })

  test('notes that need a third voice are all kept, with another length, and reported', () => {
    // A whole C and a half G held while an E of a quarter is struck.
    const track = [
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '00 903c50',
      '00 904350',
      '00 904050',
      '60 804000',
      '60 804300',
      '8140 803c00',
    ]
    const file = fileOf(track)
    assert.deepEqual(written(importMidi(file, 'score').score), [
      [
        ['E4 quarter', 'rest quarter', 'rest half'],
        ['C4+G4 half', 'rest half'],
      ],
    ])
    assert.deepEqual(reported(file), [
      'Notes of a third voice, made longer or shorter to fit in two: changed 1',
    ])
  })

  test('a note the file never ends is a quarter long', () => {
    const file = fileOf([FOUR_FOUR, C_MAJOR, '00 c04a', '00 903c50'])
    assert.deepEqual(written(importMidi(file, 'score').score), [
      [['C4 quarter', 'rest quarter', 'rest half']],
    ])
    assert.deepEqual(reported(file), [
      'Notes the file never ends, now a quarter note long: changed 1',
    ])
  })
})

describe('what the measures say', () => {
  test('a file with no time or key signature is in four-four, in the key that fits it best', () => {
    // D, F sharp, A, and C sharp.
    const file = fileOf([
      '00 c04a',
      '00 903e50',
      '60 803e00',
      '00 904250',
      '60 804200',
      '00 904550',
      '60 804500',
      '00 904950',
      '60 804900',
    ])
    const { score } = importMidi(file, 'score')
    assert.deepEqual(score.measures, [
      {
        time: { beats: 4, beatType: 4 },
        key: { fifths: 2, mode: 'major' },
        tempo: 120,
      },
    ])
    assert.deepEqual(written(score), [
      [['D4 quarter', 'F#4 quarter', 'A4 quarter', 'C#5 quarter']],
    ])
    assert.deepEqual(reported(file), [
      'Time signatures: the file has none, so 4/4: changed 1',
      'Key signature, a guess from the notes: the file has none: changed 1',
    ])
  })

  test('a tempo that changes inside a measure leaves the next measure on time', () => {
    // Two quarters at 120 a minute and two at 60: three seconds in all.
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '00 903c50',
      '8140 803c00',
      '00 ff5103 0f4240',
      '8140 903e50',
      '60 803e00',
    ])
    const { score } = importMidi(file, 'score')
    assert.deepEqual(
      performScore(score).notes.map(({ start }) => start),
      [0, 3],
    )
    assert.deepEqual(reported(file), [
      'Tempo changes inside a measure, now one tempo all through it: changed 1',
    ])
  })

  test('a time signature inside a measure starts a new one there', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '8140 ff5804 03021808',
      '00 903c50',
      '8220 803c00',
    ])
    const { score } = importMidi(file, 'score')
    assert.deepEqual(
      score.measures.map(({ time }) => time),
      [
        { beats: 2, beatType: 4 },
        { beats: 3, beatType: 4 },
      ],
    )
    assert.deepEqual(written(score), [[['rest half']], [['C4 half.']]])
  })

  test('a first measure with notes and a shorter time than the next is a pickup', () => {
    const file = fileOf([
      '00 ff5804 01021808',
      C_MAJOR,
      '00 903c50',
      '60 803c00',
      '00 ff5804 04021808',
      '00 903c50',
      '8300 803c00',
    ])
    const { score, report } = importMidi(file, 'score')
    assert.deepEqual(
      score.measures.map(({ time, pickup }) => ({ ...time, pickup })),
      [
        { beats: 4, beatType: 4, pickup: true },
        { beats: 4, beatType: 4, pickup: undefined },
      ],
    )
    assert.deepEqual(written(score), [[['C4 quarter']], [['C4 whole']]])
    assert.deepEqual(
      report.items.map(({ what }) => what),
      [
        'The part without a name, now a piano part',
        'A short first measure, read as a pickup',
      ],
    )
  })
})

describe('tracks become parts', () => {
  const NOTE = ['00 903c50', '60 803c00']
  const parts = (bytes: Uint8Array) =>
    importMidi(bytes, 'score').score.parts.map(({ instrument, staves }) => [
      instrument,
      ...staves.map(({ measures }) => measures[0]?.clef),
    ])

  test('by their name, and with none that says it, by their program', () => {
    const file = fileOf(
      [FOUR_FOUR, C_MAJOR],
      // "Guitar" on a piano's program, and a guitar's program with no name.
      ['00 ff0306 477569746172', '00 c000', ...NOTE],
      ['00 c119', '00 913c50', '60 813c00'],
      // A violin, and a recorder above and below where a soprano starts.
      ['00 c228', '00 923c50', '60 823c00'],
      ['00 c34a', '00 934850', '60 834800'],
      ['00 c44a', '00 944750', '60 844700'],
    )
    assert.deepEqual(parts(file), [
      ['guitar', 'treble8vb'],
      ['guitar', 'treble8vb'],
      ['recorder', 'treble'],
      ['recorder', 'treble8va'],
      ['recorder', 'treble'],
    ])
    assert.deepEqual(reported(file), [
      'The part without a name, now a recorder part: changed 1',
    ])
  })

  test('a piano on one track is split between its staves at middle C', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c000',
      '00 903c50',
      '00 903b50',
      '8300 803c00',
      '00 803b00',
    ])
    const { score } = importMidi(file, 'score')
    assert.deepEqual(parts(file), [['piano', 'treble', 'bass']])
    assert.deepEqual(written(score, 0), [[['C4 whole']]])
    assert.deepEqual(written(score, 1), [[['B3 whole']]])
  })

  test('the sustain pedal is read under the lower staff, with its retake', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c000',
      // Down with the first of four quarter notes, lifted and put down
      // again at the third, and lifted at the end.
      '00 b0407f',
      '00 903050',
      '60 803000',
      '00 903050',
      '60 803000',
      '00 b04000',
      '00 b0407f',
      '00 903050',
      '60 803000',
      '00 903050',
      '60 803000',
      '00 b04000',
    ])
    const { score, report } = importMidi(file, 'score')
    const [voice] = score.parts[0]?.staves[1]?.measures[0]?.voices ?? []
    assert.deepEqual(
      voice?.events.map(({ pedalStart, pedalEnd }) => [pedalStart, pedalEnd]),
      [
        [true, undefined],
        [undefined, true],
        [true, undefined],
        [undefined, true],
      ],
    )
    assert.deepEqual(report.items, [])
  })

  // Where the pedal goes down and lifts on each staff's first voice: 'P'
  // before the event it goes down on and '^' after the one it lifts after.
  const pedalsIn = (file: Uint8Array): string[] => {
    const { score, report } = importMidi(file, 'score')
    assert.deepEqual(report.items, [])
    return (score.parts[0]?.staves ?? []).map(({ measures }) =>
      measures
        .flatMap(({ voices }) => voices[0]?.events ?? [])
        .map(
          ({ pedalStart, pedalEnd }) =>
            (pedalStart ? 'P' : '') + '.' + (pedalEnd ? '^' : ''),
        )
        .join(' '),
    )
  }

  test('a pedal that goes down just after each note and lifts just after the next is under each note', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c000',
      // Two half notes. The foot goes down a sixteenth after each and lifts
      // a little after the next is struck.
      '00 903050',
      '18 b0407f',
      '8128 803000',
      '00 903250',
      '0a b04000',
      '0e b0407f',
      '8128 803200',
      '0a b04000',
    ])
    assert.deepEqual(pedalsIn(file), ['.', 'P.^ P.^'])
  })

  test('a pedal on the track of either hand is the piano’s', () => {
    const right = ['00 c000', '00 904850', '8300 804800']
    const left = ['00 c000', '00 903050', '8300 803000']
    const pedalled = (hand: string[]) => [
      ...hand.slice(0, 1),
      '00 b0407f',
      ...hand.slice(1),
      '00 b04000',
    ]
    for (const hands of [
      [pedalled(right), left],
      [right, pedalled(left)],
      [pedalled(right), pedalled(left)],
    ]) {
      assert.deepEqual(pedalsIn(fileOf([FOUR_FOUR, C_MAJOR], ...hands)), [
        '.',
        'P.^',
      ])
    }
  })

  test('a pedal taken again while the lower hand holds one note is on the upper hand’s', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c000',
      // A whole note under four quarter notes, with a pedal for each half.
      '00 b0407f',
      '00 903050',
      '00 904850',
      '60 804800',
      '00 904a50',
      '60 804a00',
      '00 b04000',
      '00 b0407f',
      '00 904c50',
      '60 804c00',
      '00 904d50',
      '60 804d00',
      '00 803000',
      '00 b04000',
    ])
    assert.deepEqual(pedalsIn(file), ['P. .^ P. .^', '.'])
  })

  test('a pedal on a part that is no piano’s is left out, and the report says so', () => {
    const file = fileOf(
      [FOUR_FOUR, C_MAJOR],
      ['00 c04a', '00 b0407f', '00 904850', '60 804800', '00 b04000'],
    )
    assert.deepEqual(reported(file), [
      'Pedal marks on a part that is no piano’s: dropped 1',
    ])
  })

  test("a piano's two hands on two tracks are one part, the higher hand above", () => {
    const file = fileOf(
      [FOUR_FOUR, C_MAJOR],
      ['00 ff0304 4c656674', '00 c000', '00 903e50', '8300 803e00'],
      ['00 ff0305 5269676874', '00 c100', '00 914050', '8300 814000'],
    )
    const { score } = importMidi(file, 'score')
    assert.deepEqual(parts(file), [['piano', 'treble', 'bass']])
    assert.deepEqual(written(score, 0), [[['E4 whole']]])
    assert.deepEqual(written(score, 1), [[['D4 whole']]])
  })

  test('drums, lyrics, and pitch bends are left out and reported', () => {
    const file = fileOf([
      FOUR_FOUR,
      C_MAJOR,
      '00 c04a',
      '00 992450',
      '00 ff0502 6c61',
      '00 903c50',
      '00 e00050',
      '60 803c00',
      '00 892400',
    ])
    assert.deepEqual(written(importMidi(file, 'score').score), [
      [['C4 quarter', 'rest quarter', 'rest half']],
    ])
    assert.deepEqual(reported(file), [
      'Drum notes: dropped 1',
      'Lyrics: dropped 1',
      'Pitch bends: dropped 1',
    ])
  })
})
