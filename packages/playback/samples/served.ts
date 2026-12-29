// The recordings as the app serves them: each one's name and size, known
// from the list alone, and its bytes, which are fetched once and kept on
// this computer.

import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { SOUNDS } from '@gakufu/core'
import type { SampleFiles } from '../src/sampleFiles.ts'
import { isSampled, type SampledSound } from '../src/sounds.ts'
import { SAMPLE_SETS, type PinnedFile } from './sets.ts'
import { cutBytes, cutWav } from './wav.ts'

// The folder of the build that the recordings are served from. Each sound
// has a folder of its own in it, since its files are fetched together.
export const SERVED_FROM = 'later/sounds/'

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

// A served file is named by its note, and by what it holds: a browser that
// has kept it under one name is never given other bytes under that name.
function servedName(file: PinnedFile): string {
  const held = file.frames
    ? sha256(`${file.sha256} ${file.frames.join(' ')}`)
    : file.sha256
  return `${file.midi}-${held.slice(0, 8)}${extname(file.path)}`
}

function addressOf(sound: SampledSound, file: PinnedFile): string {
  return `${SERVED_FROM}${sound}/${servedName(file)}`
}

// Where one sound's recordings are served, and how large they are.
function servedSet(sound: SampledSound): SampleFiles {
  const { files } = SAMPLE_SETS[sound]
  return {
    bytes: files.reduce(
      (sum, file) => sum + (file.frames ? cutBytes(file.frames) : file.bytes),
      0,
    ),
    files: files.map((file) => ({
      midi: file.midi,
      address: addressOf(sound, file),
    })),
  }
}

export function servedSamples(): Record<SampledSound, SampleFiles> {
  return {
    'grand-piano': servedSet('grand-piano'),
    'nylon-guitar': servedSet('nylon-guitar'),
    'steel-guitar': servedSet('steel-guitar'),
    'baroque-recorder': servedSet('baroque-recorder'),
    flute: servedSet('flute'),
  }
}

const KEPT = new URL('../node_modules/.cache/samples/', import.meta.url)

// A file of the list as it was published, from this computer if it was
// fetched before. It is checked against its sum either way.
async function pinned(from: string, file: PinnedFile): Promise<Buffer> {
  const kept = new URL(file.sha256, KEPT)
  const had = await readFile(kept).catch(() => undefined)
  if (had && sha256(had) === file.sha256) return had
  const address = from + file.path.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(address)
  if (!response.ok) {
    throw new Error(`${address} was not fetched: ${response.status}`)
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== file.sha256) {
    throw new Error(`${address} is not the file whose SHA-256 is listed`)
  }
  await mkdir(KEPT, { recursive: true })
  // Written under another name first, so half a file is never taken for
  // the whole.
  const unfinished = new URL(`${file.sha256}.${process.pid}`, KEPT)
  await writeFile(unfinished, bytes)
  await rename(unfinished, kept)
  return bytes
}

// The bytes of the file served at an address, or nothing when no
// recording is served there.
export async function servedFile(address: string): Promise<Buffer | undefined> {
  for (const sound of SOUNDS.filter(isSampled)) {
    const { from, files } = SAMPLE_SETS[sound]
    const file = files.find((one) => addressOf(sound, one) === address)
    if (!file) continue
    const bytes = await pinned(from, file)
    return file.frames ? cutWav(bytes, file.frames) : bytes
  }
  return undefined
}
