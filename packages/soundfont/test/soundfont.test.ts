import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, test } from 'node:test'
import {
  layersOfSound,
  openSoundfont,
  readCompressed,
  readFrames,
  SoundfontError,
  type Layer,
} from '../src/index.ts'
import {
  chunk,
  range,
  soundfontBytes,
  type WrittenSoundfont,
  type Zone,
} from './soundfontFile.ts'

async function fixture(name: string): Promise<File> {
  const bytes = await readFile(new URL(`fixtures/${name}`, import.meta.url))
  return new File([bytes], name)
}

function openBytes(bytes: Uint8Array<ArrayBuffer>, name = 'made.sf2') {
  return openSoundfont(new File([bytes], name))
}

// The generators' numbers.
const START = 0
const LOOP_START = 2
const ATTACK = 34
const DECAY = 36
const SUSTAIN = 37
const RELEASE = 38
const INSTRUMENT = 41
const KEYS = 43
const VELOCITIES = 44
const ATTENUATION = 48
const SEMITONES = 51
const CENTS = 52
const SAMPLE = 53
const LOOPS = 54
const ROOT_KEY = 58

const TONE = { data: new Int16Array(100).fill(1000) }

// A soundfont of one preset, with one instrument, that plays one recording,
// but for what a test changes.
function withOne(changed: Partial<WrittenSoundfont>): WrittenSoundfont {
  return {
    presets: [{ name: 'One', program: 0, zones: [[[INSTRUMENT, 0]]] }],
    instruments: [[[[SAMPLE, 0]]]],
    samples: [TONE],
    ...changed,
  }
}

// A soundfont's bytes with more chunks at the end of its tables, which end the
// file.
function withInTables(
  bytes: Uint8Array<ArrayBuffer>,
  ...chunks: Uint8Array[]
): Uint8Array<ArrayBuffer> {
  const more = chunks.flatMap((one) => [...one])
  const whole = Uint8Array.from([...bytes, ...more])
  const view = new DataView(whole.buffer)
  const lists = [0, new TextDecoder('latin1').decode(bytes).indexOf('pdta') - 8]
  for (const at of lists) {
    view.setUint32(at + 4, view.getUint32(at + 4, true) + more.length, true)
  }
  return whole
}

// An Ogg Vorbis file with the first header there is, and so many empty packets
// after it, each of a block of 2048 frames.
function vorbis(packets: number): Uint8Array {
  const page = (isFirst: boolean, sizes: number[], data: number[]) => [
    ...new TextEncoder().encode('OggS'),
    ...[0, isFirst ? 2 : 0, ...Array<number>(20).fill(0), sizes.length],
    ...sizes,
    ...data,
  ]
  const header = new Uint8Array(30)
  header.set([1, ...new TextEncoder().encode('vorbis')])
  header[11] = 1
  new DataView(header.buffer).setUint32(12, 44100, true)
  header[28] = 0xb8
  header[29] = 1
  const pages = [page(true, [header.length], [...header])]
  for (let left = packets; left > 0; left -= 255) {
    pages.push(page(false, Array<number>(Math.min(left, 255)).fill(0), []))
  }
  return Uint8Array.from(pages.flat())
}

async function layersIn(written: WrittenSoundfont): Promise<Layer[]> {
  const font = await openBytes(soundfontBytes(written))
  const [sound] = font.presets
  assert.ok(sound)
  return layersOfSound(font, sound) ?? []
}

async function layerIn(changed: Partial<WrittenSoundfont>): Promise<Layer> {
  const layers = await layersIn(withOne(changed))
  assert.equal(layers.length, 1)
  assert.ok(layers[0])
  return layers[0]
}

describe('a soundfont', () => {
  test('lists its sounds by bank and program, each with the name of the file it is of', async () => {
    const font = await openSoundfont(await fixture('tones.sf2'))
    assert.equal(font.name, 'Test tones')
    assert.equal(font.presets.length, 14)
    assert.deepEqual(font.presets.slice(0, 3), [
      {
        font: font.id,
        fontName: 'Test tones',
        bank: 0,
        program: 0,
        name: 'Reed',
      },
      {
        font: font.id,
        fontName: 'Test tones',
        bank: 0,
        program: 24,
        name: 'Pluck',
      },
      {
        font: font.id,
        fontName: 'Test tones',
        bank: 1,
        program: 0,
        name: 'Reed, 1 higher',
      },
    ])
  })

  test('goes by its file where it has no name of its own', async () => {
    const font = await openBytes(soundfontBytes(withOne({})), 'My piano.sf2')
    assert.equal(font.name, 'My piano')
  })

  test('is known again under another file name, and told from another soundfont', async () => {
    const file = await fixture('tones.sf2')
    const font = await openSoundfont(file)
    const renamed = await openSoundfont(new File([file], 'copy.sf2'))
    const other = await openSoundfont(await fixture('tones.sf3'))
    assert.equal(renamed.id, font.id)
    assert.notEqual(other.id, font.id)
  })

  test('is opened without reading its samples', async (t) => {
    const samples = [{ data: new Int16Array(50_000) }]
    const file = new File([soundfontBytes(withOne({ samples }))], 'large.sf2')
    const slice = t.mock.method(Blob.prototype, 'slice')
    await openSoundfont(file)
    const read = slice.mock.calls.reduce(
      (sum, { result }) => sum + (result?.size ?? 0),
      0,
    )
    assert.ok(read < 2000, `${read} bytes were read`)
  })

  test('is opened without reading a chunk that no sound uses, however large', async (t) => {
    const junk = chunk('junk', new Uint8Array(1_000_000))
    const bytes = withInTables(soundfontBytes(withOne({})), junk)
    const slice = t.mock.method(Blob.prototype, 'slice')
    const font = await openBytes(bytes)
    assert.equal(font.presets.length, 1)
    const read = slice.mock.calls.reduce(
      (sum, { result }) => sum + (result?.size ?? 0),
      0,
    )
    assert.ok(read < 2000, `${read} bytes were read`)
  })

  test('is told from another that is as long, by what its sounds are played with', async () => {
    const withAttack = (attack: number) =>
      openBytes(
        soundfontBytes(
          withOne({
            instruments: [
              [
                [
                  [ATTACK, attack],
                  [SAMPLE, 0],
                ],
              ],
            ],
          }),
        ),
      )
    const [one, other] = [await withAttack(0), await withAttack(1)]
    assert.equal(one.file.size, other.file.size)
    assert.notEqual(one.id, other.id)
  })

  test('gives the first frames of a recording as numbers up to 1', async () => {
    const data = Int16Array.from([0, 16384, -32768, 8192, 1, 2])
    const font = await openBytes(
      soundfontBytes(withOne({ samples: [TONE, { data }] })),
    )
    const [, sample] = font.records.samples
    assert.ok(sample)
    assert.deepEqual(
      [...(await readFrames(font, sample, 4))],
      [0, 0.5, -1, 0.25],
    )
    assert.equal((await readFrames(font, sample, 1000)).length, 6)
  })

  test('gives a compressed recording as the Ogg file it is, with the rate that says', async () => {
    const font = await openSoundfont(await fixture('tones.sf3'))
    const [sample] = font.records.samples
    assert.ok(sample)
    const { bytes, rate } = await readCompressed(font, sample)
    assert.equal(bytes.byteLength, sample.to - sample.from)
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'OggS')
    assert.equal(rate, 22050)
  })
})

describe('a layer', () => {
  test('is played for the keys and the strengths its zone is for, at its own pitch on its own key', async () => {
    const font = await openSoundfont(await fixture('tones.sf2'))
    const [reed] = font.presets
    assert.ok(reed)
    const layers = layersOfSound(font, reed) ?? []
    assert.deepEqual(
      layers.map(({ keys, velocities, cents, round }) => ({
        keys,
        velocities,
        cents,
        round,
      })),
      [
        {
          keys: { from: 0, to: 62 },
          velocities: { from: 0, to: 127 },
          // A middle C is three keys above the A it was recorded at.
          cents: 300,
          round: { from: 400, to: 1400 },
        },
        {
          keys: { from: 63, to: 127 },
          velocities: { from: 0, to: 100 },
          cents: -900,
          round: { from: 400, to: 1400 },
        },
        {
          keys: { from: 63, to: 127 },
          velocities: { from: 101, to: 127 },
          cents: -900,
          round: { from: 400, to: 1400 },
        },
      ],
    )
  })

  test('goes round the same frames in a compressed recording', async () => {
    const font = await openSoundfont(await fixture('tones.sf3'))
    const [reed, pluck] = font.presets
    assert.ok(reed && pluck)
    assert.deepEqual(layersOfSound(font, reed)?.[1]?.round, {
      from: 400,
      to: 1400,
    })
    assert.equal(layersOfSound(font, pluck)?.[0]?.round, undefined)
  })

  test('has what its preset sets added to what its instrument sets', async () => {
    const layer = await layerIn({
      presets: [
        {
          name: 'One',
          program: 0,
          zones: [
            [
              [KEYS, range(40, 80)],
              [VELOCITIES, range(20, 127)],
              [ATTENUATION, 30],
              [SEMITONES, 12],
              [RELEASE, 1200],
              [INSTRUMENT, 0],
            ],
          ],
        },
      ],
      instruments: [
        [
          [
            [KEYS, range(60, 127)],
            [VELOCITIES, range(0, 90)],
            [ATTENUATION, 60],
            [ATTACK, 0],
            [DECAY, 1200],
            [SUSTAIN, 200],
            [RELEASE, 0],
            [SEMITONES, -1],
            [CENTS, 25],
            [ROOT_KEY, 48],
            [SAMPLE, 0],
          ],
        ],
      ],
      samples: [{ ...TONE, key: 72, correction: -5 }],
    })
    assert.deepEqual(layer.keys, { from: 60, to: 80 })
    assert.deepEqual(layer.velocities, { from: 20, to: 90 })
    assert.equal(layer.attenuation, 9)
    // An octave up from the root key, one more from the preset, a semitone
    // down, and 20 cents up.
    assert.equal(layer.cents, 1200 + 1200 - 100 + 25 - 5)
    const { attack, decay, sustain, release } = layer.envelope
    assert.deepEqual(
      { attack, decay, sustain, release },
      { attack: 1, decay: 2, sustain: 20, release: 2 },
    )
  })

  test('holds what a file sets past the range of the format to the end of it', async () => {
    const past = (value: number): Zone => [
      [ATTACK, value],
      [DECAY, value],
      [SUSTAIN, value],
      [ATTENUATION, value],
      [SEMITONES, value],
      [SAMPLE, 0],
    ]
    const most = await layerIn({ instruments: [[past(32767)]] })
    assert.equal(most.attenuation, 144)
    assert.equal(most.cents, 12_000)
    assert.equal(most.envelope.sustain, 144)
    assert.equal(Math.round(most.envelope.attack), 102)
    const least = await layerIn({ instruments: [[past(-32768)]] })
    assert.equal(least.attenuation, 0)
    assert.equal(least.cents, -12_000)
    assert.equal(least.envelope.sustain, 0)
    assert.equal(least.envelope.decay, 2 ** -10)
  })

  test('has what the first zone of its instrument sets for all, but for what its own sets', async () => {
    const all: Zone = [
      [RELEASE, 0],
      [ATTENUATION, 100],
    ]
    const layers = await layersIn(
      withOne({
        instruments: [
          [
            all,
            [
              [KEYS, range(0, 59)],
              [SAMPLE, 0],
            ],
            [
              [KEYS, range(60, 127)],
              [ATTENUATION, 20],
              [SAMPLE, 0],
            ],
          ],
        ],
      }),
    )
    assert.deepEqual(
      layers.map(({ attenuation, envelope }) => [
        attenuation,
        envelope.release,
      ]),
      [
        [10, 1],
        [2, 1],
      ],
    )
  })

  test('starts and goes round where its zone moves that to', async () => {
    const layer = await layerIn({
      instruments: [
        [
          [
            [START, 10],
            [LOOP_START, 5],
            [LOOPS, 1],
            [SAMPLE, 0],
          ],
        ],
      ],
      samples: [{ ...TONE, loop: { from: 20, to: 90 } }],
    })
    assert.equal(layer.from, 10)
    assert.deepEqual(layer.round, { from: 25, to: 90 })
  })

  test('that no key can reach is left out', async () => {
    const zones: Zone[] = [
      [
        [KEYS, range(0, 40)],
        [INSTRUMENT, 0],
      ],
    ]
    const layers = await layersIn(
      withOne({
        presets: [{ name: 'One', program: 0, zones }],
        instruments: [
          [
            [
              [KEYS, range(41, 127)],
              [SAMPLE, 0],
            ],
          ],
        ],
      }),
    )
    assert.deepEqual(layers, [])
  })

  test('is one for a left and a right that are played alike, and two where they differ', async () => {
    const samples = [TONE, TONE]
    const side = (sample: number, ...more: Zone): Zone => [
      ...more,
      [SAMPLE, sample],
    ]
    const alike = await layersIn(
      withOne({ samples, instruments: [[side(0), side(1)]] }),
    )
    assert.deepEqual(
      alike.map(({ samples: both }) => both.map(({ from }) => from)),
      [[0, 146]],
    )
    const apart = await layersIn(
      withOne({ samples, instruments: [[side(0), side(1, [CENTS, 7])]] }),
    )
    assert.equal(apart.length, 2)
  })
})

describe('a file is refused in words', () => {
  const refused = (opening: Promise<unknown>, message: string) =>
    assert.rejects(opening, new SoundfontError(message))
  const NOT_ONE = 'This is no soundfont. Choose an .sf2 or .sf3 file.'
  const DAMAGED = 'The soundfont is damaged. Download it again.'
  const wave = chunk('RIFF', new TextEncoder().encode('WAVE'))

  for (const [what, bytes] of [
    ['is empty', new Uint8Array()],
    ['is some text', new TextEncoder().encode('Not a soundfont, but words.')],
    ['is a WAV', Uint8Array.from(wave)],
  ] as const) {
    test(`when it ${what}`, () => refused(openBytes(bytes), NOT_ONE))
  }

  test('when it broke off anywhere on its way', async () => {
    const whole = soundfontBytes(withOne({}))
    for (let length = 12; length < whole.length; length += 1) {
      await refused(openBytes(whole.slice(0, length)), DAMAGED)
    }
  })

  test('when the end of it is empty', () => {
    const bytes = soundfontBytes(withOne({}))
    bytes.fill(0, 300)
    return refused(openBytes(bytes), DAMAGED)
  })

  test('when a sound names an instrument or a recording that is not there', async () => {
    await refused(
      layersIn(
        withOne({
          presets: [{ name: 'One', program: 0, zones: [[[INSTRUMENT, 5]]] }],
        }),
      ),
      DAMAGED,
    )
    await refused(
      layersIn(withOne({ instruments: [[[[SAMPLE, 5]]]] })),
      DAMAGED,
    )
  })

  test('when a recording goes on past the end of the samples', async () => {
    const font = await openBytes(soundfontBytes(withOne({})))
    const [sample] = font.records.samples
    assert.ok(sample)
    await refused(readFrames(font, { ...sample, to: 1000 }, Infinity), DAMAGED)
  })

  test('when a sound brings together more zones than any instrument has', async () => {
    const TOO_MANY = 'This sound has too many parts. Choose another.'
    // A few kilobytes that come to a million layers, and as many that no key
    // reaches.
    for (const keys of [range(0, 127), range(1, 0)]) {
      const written = withOne({
        presets: [
          {
            name: 'One',
            program: 0,
            zones: Array<Zone>(1000).fill([[INSTRUMENT, 0]]),
          },
        ],
        instruments: [
          Array<Zone>(1000).fill([
            [KEYS, keys],
            [SAMPLE, 0],
          ]),
        ],
      })
      await refused(layersIn(written), TOO_MANY)
    }
  })

  test('when it has more sounds than a list is good for', () => {
    const presets = Array.from({ length: 4001 }, (_, index) => ({
      name: 'One',
      bank: index >> 7,
      program: index % 128,
      zones: [[[INSTRUMENT, 0]]] as Zone[],
    }))
    return refused(
      openBytes(soundfontBytes(withOne({ presets }))),
      'This soundfont has too many sounds. Choose another.',
    )
  })

  test('when its tables are among more chunks than the format has', () => {
    const empty = chunk('junk')
    const many = Array<Uint8Array>(200).fill(empty)
    return refused(
      openBytes(withInTables(soundfontBytes(withOne({})), ...many)),
      DAMAGED,
    )
  })

  test('when a compressed recording would unpack to more than minutes, however few its bytes are', async () => {
    const opened = async (data: Uint8Array) => {
      const font = await openBytes(
        soundfontBytes(withOne({ samples: [{ data }] })),
      )
      const [sample] = font.records.samples
      assert.ok(sample)
      return readCompressed(font, sample)
    }
    assert.equal((await opened(vorbis(10))).rate, 44100)
    // An hour of silence, at 1024 frames a packet.
    await refused(
      opened(vorbis(155_000)),
      'A recording in that .sf3 is too long. Choose another.',
    )
    // Music after what the first pages own up to.
    const hidden = Uint8Array.from([...vorbis(10), 0, ...vorbis(10)])
    await refused(opened(hidden), DAMAGED)
  })

  test('when a compressed recording is no Ogg Vorbis', async () => {
    const samples = [{ data: new Uint8Array(100) }]
    const font = await openBytes(soundfontBytes(withOne({ samples })))
    const [sample] = font.records.samples
    assert.ok(sample)
    await refused(readCompressed(font, sample), DAMAGED)
  })

  test('when its recordings are in the chip of a sound card', () =>
    refused(
      layersIn(withOne({ samples: [{ ...TONE, isInRom: true }] })),
      'This sound’s samples are not in the file.',
    ))

  test('when the browser can no longer read it', async (t) => {
    const file = await fixture('tones.sf2')
    t.mock.method(Blob.prototype, 'arrayBuffer', () =>
      Promise.reject(new DOMException('Gone', 'NotReadableError')),
    )
    await refused(
      openSoundfont(file),
      'The browser can’t read that file any more. Import it again.',
    )
  })
})
