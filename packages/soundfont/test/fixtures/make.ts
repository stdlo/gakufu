// Makes the soundfonts in this folder: `node make.ts`, with `ffmpeg` on the
// path, which makes the samples of the .sf3 into Ogg Vorbis.

import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import {
  range,
  soundfontBytes,
  type WrittenSample,
  type WrittenSoundfont,
  type Zone,
} from '../soundfontFile.ts'

const RATE = 22050

// The generators' numbers.
const RELEASE = 38
const INSTRUMENT = 41
const KEYS = 43
const VELOCITIES = 44
const SEMITONES = 51
const SAMPLE = 53
const LOOPS = 54

// A tone whose wave is so many samples long, with an overtone an octave up.
function tone(
  frames: number,
  period: number,
  loudness: (frame: number) => number,
): Int16Array {
  return Int16Array.from({ length: frames }, (_, frame) => {
    const turn = (2 * Math.PI * frame) / period
    const wave = Math.sin(turn) * 0.7 + Math.sin(2 * turn) * 0.3
    return Math.round(wave * loudness(frame) * 32767)
  })
}

// An A below middle C, at 220.5 Hz, and the one above it, held at one
// loudness and gone round from ten waves before the end.
const low = tone(1500, 100, () => 0.3)
const high = tone(1500, 50, () => 0.3)
// The upper one struck hard, twice as loud.
const hard = tone(1500, 50, () => 0.6)
// The lower one plucked, dying away.
const plucked = tone(3000, 100, (frame) => 0.6 * (1 - frame / 3000) ** 2)

const samples = [
  { data: low, key: 57, loop: { from: 400, to: 1400 } },
  { data: high, key: 69, loop: { from: 400, to: 1400 } },
  { data: hard, key: 69, loop: { from: 400, to: 1400 } },
  { data: plucked, key: 57 },
]

const reed: Zone[] = [
  // What the first zone sets, all the others have: they go round, and take
  // about a third of a second to die away.
  [
    [RELEASE, -1902],
    [LOOPS, 1],
  ],
  [
    [KEYS, range(0, 62)],
    [SAMPLE, 0],
  ],
  [
    [KEYS, range(63, 127)],
    [VELOCITIES, range(0, 100)],
    [SAMPLE, 1],
  ],
  [
    [KEYS, range(63, 127)],
    [VELOCITIES, range(101, 127)],
    [SAMPLE, 2],
  ],
]

const presets: WrittenSoundfont['presets'] = [
  { name: 'Reed', program: 0, zones: [[[INSTRUMENT, 0]]] },
  { name: 'Pluck', program: 24, zones: [[[INSTRUMENT, 1]]] },
  // Enough others that the list of them has a field to find one by.
  ...Array.from({ length: 12 }, (_, index) => {
    const zone: Zone = [
      [SEMITONES, index + 1],
      [INSTRUMENT, 0],
    ]
    const name = `Reed, ${index + 1} higher`
    return { name, bank: 1, program: index, zones: [zone] }
  }),
]

function vorbis(data: Int16Array): Uint8Array {
  return execFileSync(
    'ffmpeg',
    [
      ...['-loglevel', 'error', '-f', 's16le', '-ar', `${RATE}`, '-ac', '1'],
      ...['-i', 'pipe:0', '-c:a', 'libvorbis', '-q:a', '4'],
      ...['-bitexact', '-f', 'ogg', 'pipe:1'],
    ],
    { input: Buffer.from(data.buffer) },
  )
}

async function write(file: string, samples: WrittenSample[]): Promise<void> {
  const instruments: Zone[][] = [reed, [[[SAMPLE, 3]]]]
  const written = { name: 'Test tones', presets, instruments, samples }
  await writeFile(new URL(file, import.meta.url), soundfontBytes(written))
}

await write('tones.sf2', samples)
await write(
  'tones.sf3',
  samples.map((sample) => ({ ...sample, data: vorbis(sample.data) })),
)
