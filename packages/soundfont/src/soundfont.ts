// A soundfont file, opened: what is in it is known from its tables, and the
// samples stay in the file until some are asked for.

import type { ImportedSound } from '@gakufu/core'
import { DAMAGED, IN_A_CHIP, SoundfontError } from './error.ts'
import { layersOf, type Layer } from './layers.ts'
import { readRecords, type Records, type SampleRecord } from './records.ts'
import { bytesOf, chunksIn, nameIn, textAt, type Chunk } from './riff.ts'
import { vorbisIn } from './vorbis.ts'

const NOT_ONE = 'This is no soundfont. Choose an .sf2 or .sf3 file.'
const TOO_MANY = 'This soundfont has too many sounds. Choose another.'
const TOO_LONG = 'A recording in that .sf3 is too long. Choose another.'

// The most sounds that are listed. A large soundfont has some three hundred.
const MOST_SOUNDS = 4000
// The most frames that a compressed recording may unpack to, which is some six
// minutes. The longest in a large soundfont lasts 15 seconds, and one of short
// blocks can be taken for nine times what it is.
const MOST_UNPACKED = 16_000_000

export type Soundfont = {
  // Two copies of one file have the same, whatever each is called.
  id: string
  name: string
  file: File
  // Its sounds, by their numbers.
  presets: ImportedSound[]
  records: Records
  samples: Chunk
}

function presetsOf(
  { presets }: Records,
  font: string,
  fontName: string,
): ImportedSound[] {
  const sounds = new Map<string, ImportedSound>()
  for (const { bank, program, name, zones } of presets) {
    const numbers = `${bank}:${program}`
    // Of two with the same numbers the first is meant, and one with no zones
    // is none.
    if (zones.length === 0 || sounds.has(numbers)) continue
    sounds.set(numbers, { font, fontName, bank, program, name })
  }
  if (sounds.size > MOST_SOUNDS) throw new SoundfontError(TOO_MANY)
  return [...sounds.values()].toSorted(
    (a, b) => a.bank - b.bank || a.program - b.program,
  )
}

async function isRiff(file: Blob): Promise<boolean> {
  const start = await bytesOf(file, 0, 12)
  return (
    start.byteLength === 12 &&
    textAt(start, 0, 4) === 'RIFF' &&
    textAt(start, 8, 4) === 'sfbk'
  )
}

// Opens a soundfont by reading its tables, which are a few hundred kilobytes
// of a file that may be hundreds of megabytes. Rejects with a
// `SoundfontError` when it is damaged or is none. It goes by its own name, or
// by the file's where it has none.
export async function openSoundfont(file: File): Promise<Soundfont> {
  if (!(await isRiff(file))) throw new SoundfontError(NOT_ONE)
  const bank = (await chunksIn(file, 0, file.size)).get('sfbk')
  const parts = bank && (await chunksIn(file, bank.from, bank.to))
  const [info, data, tables] = ['INFO', 'sdta', 'pdta'].map((name) =>
    parts?.get(name),
  )
  if (!info || !data || !tables) throw new SoundfontError(DAMAGED)
  const samples = (await chunksIn(file, data.from, data.to)).get('smpl')
  if (!samples) throw new SoundfontError(IN_A_CHIP)
  const { records, hash } = await readRecords(
    file,
    await chunksIn(file, tables.from, tables.to),
  )
  const title = (await chunksIn(file, info.from, info.to)).get('INAM')
  const ownName = title && (await nameOf(file, title))
  const name = ownName || file.name.replace(/\.[^.]+$/, '')
  // The tables say where everything in the file is, so files that have the same
  // ones, and are as long, hold the same sounds.
  const id = `${file.size.toString(36)}-${hash.toString(36)}`
  return {
    id,
    name,
    file,
    presets: presetsOf(records, id, name),
    records,
    samples,
  }
}

// The specification gives a name 256 bytes at most.
async function nameOf(file: Blob, { from, to }: Chunk): Promise<string> {
  const view = await bytesOf(file, from, Math.min(to, from + 256))
  return nameIn(textAt(view, 0, view.byteLength))
}

// What a sound of the soundfont plays, or nothing when it has no such sound.
export function layersOfSound(
  { records }: Soundfont,
  { bank, program }: ImportedSound,
): Layer[] | undefined {
  const preset = records.presets.find(
    (one) =>
      one.bank === bank && one.program === program && one.zones.length > 0,
  )
  return preset && layersOf(records, preset)
}

function rangeOf(samples: Chunk, from: number, to: number) {
  if (from > to || samples.from + to > samples.to) {
    throw new SoundfontError(DAMAGED)
  }
  return { from: samples.from + from, to: samples.from + to }
}

const FRAME_BYTES = 2

// The first frames of a recording, as many as are asked for or as there are.
export async function readFrames(
  { file, samples }: Soundfont,
  sample: SampleRecord,
  most: number,
): Promise<Float32Array<ArrayBuffer>> {
  const end = Math.min(sample.to, sample.from + most)
  const { from, to } = rangeOf(
    samples,
    sample.from * FRAME_BYTES,
    end * FRAME_BYTES,
  )
  const view = await bytesOf(file, from, to)
  const frames = new Float32Array(view.byteLength / FRAME_BYTES)
  for (let frame = 0; frame < frames.length; frame += 1) {
    frames[frame] = view.getInt16(frame * FRAME_BYTES, true) / 32768
  }
  return frames
}

// A compressed recording, as the file has it: a whole Ogg Vorbis file, which
// the browser decodes, all of it, however little of it a sound plays.
export async function readCompressed(
  { file, samples }: Soundfont,
  sample: SampleRecord,
): Promise<{ bytes: ArrayBuffer; rate: number }> {
  const { from, to } = rangeOf(samples, sample.from, sample.to)
  // None is packed to more than a byte a frame.
  if (to - from > MOST_UNPACKED) throw new SoundfontError(TOO_LONG)
  const view = await bytesOf(file, from, to)
  const { rate, mostFrames } = vorbisIn(view)
  if (mostFrames > MOST_UNPACKED) throw new SoundfontError(TOO_LONG)
  return { bytes: view.buffer, rate }
}
