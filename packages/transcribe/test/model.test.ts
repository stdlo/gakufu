import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { test } from 'node:test'
import { likelihoodsOf, loadModel, notesOf } from '../src/index.ts'

const MODEL = new URL('../model/', import.meta.url)
const FIXTURES = new URL('../../../fixtures/audio/', import.meta.url)

// The samples of a WAV file of one channel of 16-bit numbers, after its
// header of 44 bytes.
async function readWav(url: URL): Promise<Float32Array> {
  const bytes = await readFile(url)
  const samples = new Int16Array(
    bytes.buffer,
    bytes.byteOffset + 44,
    (bytes.byteLength - 44) / 2,
  )
  return Float32Array.from(samples, (sample) => sample / 32768)
}

test('the model finds the notes of eight seconds of guitar chords', async () => {
  const runtime = createRequire(import.meta.url).resolve(
    '@tensorflow/tfjs-backend-wasm',
  )
  const weights = await readFile(new URL('group1-shard1of1.bin', MODEL))
  const hear = await loadModel({
    description: JSON.parse(
      await readFile(new URL('model.json', MODEL), 'utf8'),
    ),
    weights: weights.buffer.slice(
      weights.byteOffset,
      weights.byteOffset + weights.byteLength,
    ),
    runtime: `${dirname(runtime)}/`,
  })
  const audio = await readWav(new URL('guitar-chords.wav', FIXTURES))
  const played: { midi: number; start: number }[] = JSON.parse(
    await readFile(new URL('guitar-chords.json', FIXTURES), 'utf8'),
  )
  const heard = notesOf(await likelihoodsOf(audio, hear, () => {}))

  // A played note is found when a note of its pitch is heard to start
  // within a twentieth of a second of it, each heard note counting once.
  const unmatched = [...heard]
  const found = played.filter(({ midi, start }) => {
    const index = unmatched.findIndex(
      (note) => note.midi === midi && Math.abs(note.start - start) <= 0.05,
    )
    if (index >= 0) unmatched.splice(index, 1)
    return index >= 0
  })
  // Of the 50 notes played it finds 48, and hears 17 that were not.
  assert.equal(played.length, 50)
  assert.ok(found.length >= 46, `found ${found.length} of 50`)
  assert.ok(unmatched.length <= 20, `${unmatched.length} that were not played`)
})
