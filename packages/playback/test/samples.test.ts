import assert from 'node:assert/strict'
import { test } from 'node:test'
import { releaseAddress } from '../samples/release.ts'
import { servedSamples } from '../samples/served.ts'
import { SAMPLE_SETS } from '../samples/sets.ts'
import { cutBytes, cutWav } from '../samples/wav.ts'

// A 16-bit WAV file of two channels at 8000 Hz, from its frames.
function stereoWav(frames: [number, number][]): Buffer {
  const wav = Buffer.alloc(44 + frames.length * 4)
  wav.write('RIFF', 0, 'latin1')
  wav.writeUInt32LE(36 + frames.length * 4, 4)
  wav.write('WAVEfmt ', 8, 'latin1')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(32000, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'latin1')
  wav.writeUInt32LE(frames.length * 4, 40)
  frames.forEach(([left, right], index) => {
    wav.writeInt16LE(left, 44 + index * 4)
    wav.writeInt16LE(right, 46 + index * 4)
  })
  return wav
}

test('a cut of a recording is its chosen frames, mixed to one channel, as a file of its own', () => {
  const recording = stereoWav([
    [1, 1],
    [100, 300],
    [-200, -100],
    [32767, 32767],
    [9, 9],
  ])
  const cut = cutWav(recording, [1, 4])
  assert.equal(cut.length, cutBytes([1, 4]))
  assert.equal(cut.length, 50)
  assert.equal(cut.toString('latin1', 0, 4), 'RIFF')
  assert.equal(cut.readUInt32LE(4), 42)
  // One channel, at the recording's rate.
  assert.equal(cut.readUInt16LE(22), 1)
  assert.equal(cut.readUInt32LE(24), 8000)
  assert.equal(cut.readUInt32LE(40), 6)
  assert.deepEqual(
    [cut.readInt16LE(44), cut.readInt16LE(46), cut.readInt16LE(48)],
    [200, -150, 32767],
  )
})

test('a cut past the end of a recording, or of a file that is not 16-bit, is refused', () => {
  const recording = stereoWav([
    [1, 1],
    [2, 2],
  ])
  assert.throws(() => cutWav(recording, [0, 3]), {
    message: 'The file has no frames 0 to 3: it has 2',
  })
  const eightBit = Buffer.from(recording)
  eightBit.writeUInt16LE(8, 34)
  assert.throws(() => cutWav(eightBit, [0, 1]), {
    message: 'The file is not 16-bit PCM',
  })
  assert.throws(() => cutWav(Buffer.from('RIFF0000WAVE'), [0, 1]), {
    message: 'The file has no "fmt " chunk',
  })
})

test('each sampled sound is served as so many files of so many bytes', () => {
  const served = servedSamples()
  assert.deepEqual(
    Object.entries(served).map(([sound, { bytes, files }]) => [
      sound,
      files.length,
      bytes,
    ]),
    [
      ['grand-piano', 30, 2012677],
      ['nylon-guitar', 19, 1599412],
      ['steel-guitar', 43, 785191],
      // Twelve cuts of 86,400 frames each.
      ['baroque-recorder', 12, 2074128],
      ['flute', 10, 1767518],
    ],
  )
})

test('a served recording is named by its note and what it holds, in a folder of its sound', () => {
  const { files } = servedSamples()['grand-piano']
  assert.deepEqual(files[0], {
    midi: 21,
    address: 'later/sounds/grand-piano/21-f62d50bd.mp3',
  })
  const addresses = Object.values(servedSamples()).flatMap((sound) =>
    sound.files.map(({ address }) => address),
  )
  assert.equal(new Set(addresses).size, addresses.length)
  for (const address of addresses) {
    assert.match(
      address,
      /^later\/sounds\/[a-z-]+\/\d+-[0-9a-f]{8}\.(mp3|wav)$/,
    )
  }
})

test("every recording is fetched from this project's own release, under its SHA-256", () => {
  for (const { files } of Object.values(SAMPLE_SETS)) {
    for (const file of files) {
      const extension = file.path.endsWith('.wav') ? 'wav' : 'mp3'
      assert.equal(
        releaseAddress(file),
        `https://github.com/stdlo/gakufu/releases/download/sounds-1/${file.sha256}.${extension}`,
      )
    }
  }
})

test('the source of every recording is recorded at a commit, never a branch that can move', () => {
  for (const { from, files } of Object.values(SAMPLE_SETS)) {
    assert.match(
      from,
      /^https:\/\/raw\.githubusercontent\.com\/[\w-]+\/[\w-]+\/[0-9a-f]{40}\/$/,
    )
    for (const file of files) assert.match(file.sha256, /^[0-9a-f]{64}$/)
  }
})
