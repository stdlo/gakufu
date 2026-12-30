// The tables of a soundfont that say how its samples are played: lists of
// records of one length each, which point into one another by number. The
// specification calls them its “hydra”. The two lists of modulators, which
// tie a sound to a keyboard's controllers, are not read.

import { hashOf, hashOfBytes } from '@gakufu/core'
import { DAMAGED, SoundfontError } from './error.ts'
import { bytesOf, nameIn, textAt, type Chunk } from './riff.ts'

// What a zone sets, by the number the specification gives each thing.
export type Generators = Map<number, number>

export type PresetRecord = {
  name: string
  bank: number
  program: number
  zones: Generators[]
}

// One recording: where its samples are, in frames, or in bytes for one that
// is compressed.
export type SampleRecord = {
  from: number
  to: number
  // Counted as `from` is, but for a compressed recording in frames from its
  // own start.
  loopFrom: number
  loopTo: number
  rate: number
  // The MIDI note it is of, and how many cents to raise it to be in tune.
  key: number
  correction: number
  isCompressed: boolean
  // Its samples are in a chip of the sound card the file was made for.
  isInRom: boolean
}

export type Records = {
  presets: PresetRecord[]
  instruments: Generators[][]
  samples: SampleRecord[]
}

const NAME_BYTES = 20
// The samples a second that a recording can have: as few as the specification
// allows, and as many as anything is recorded at.
const LOWEST_RATE = 400
const HIGHEST_RATE = 192_000
// One table counts another's records in 16 bits, so none has more, with the
// one that ends it.
const MOST_RECORDS = 0x10000 + 1

type Table = { view: DataView; count: number; size: number }

// A table's records but the last, which only marks the end.
async function tableOf(
  file: Blob,
  chunks: Map<string, Chunk>,
  name: string,
  size: number,
): Promise<Table> {
  const chunk = chunks.get(name)
  if (!chunk) throw new SoundfontError(DAMAGED)
  const count = (chunk.to - chunk.from) / size
  if (!Number.isInteger(count) || count < 1 || count > MOST_RECORDS) {
    throw new SoundfontError(DAMAGED)
  }
  const view = await bytesOf(file, chunk.from, chunk.to)
  return { view, count: count - 1, size }
}

function nameAt(view: DataView, at: number): string {
  return nameIn(textAt(view, at, NAME_BYTES))
}

// The numbers of the records that belong to one of another table: from the
// one its field names up to the one that the next one's does.
function rangeOf(
  owner: Table,
  index: number,
  field: number,
  owned: Table,
): number[] {
  const from = owner.view.getUint16(index * owner.size + field, true)
  const to = owner.view.getUint16((index + 1) * owner.size + field, true)
  if (from > to || to > owned.count) throw new SoundfontError(DAMAGED)
  return Array.from({ length: to - from }, (_, offset) => from + offset)
}

// The last number the specification gives a generator.
const LAST_GENERATOR = 60

// What each zone sets. The last of two values for one thing is meant.
function zonesOf(bags: Table, generators: Table): Generators[] {
  return Array.from({ length: bags.count }, (_, bag) => {
    const set: Generators = new Map()
    for (const index of rangeOf(bags, bag, 0, generators)) {
      const at = index * generators.size
      const what = generators.view.getUint16(at, true)
      if (what > LAST_GENERATOR) continue
      set.set(what, generators.view.getInt16(at + 2, true))
    }
    return set
  })
}

function zonesIn(zones: Generators[], indexes: number[]): Generators[] {
  return indexes.flatMap((index) => zones[index] ?? [])
}

function sampleAt({ view, size }: Table, index: number): SampleRecord {
  const at = index * size
  const key = view.getUint8(at + 40)
  const type = view.getUint16(at + 44, true)
  return {
    from: view.getUint32(at + 20, true),
    to: view.getUint32(at + 24, true),
    loopFrom: view.getUint32(at + 28, true),
    loopTo: view.getUint32(at + 32, true),
    rate: Math.min(
      HIGHEST_RATE,
      Math.max(LOWEST_RATE, view.getUint32(at + 36, true)),
    ),
    // A sound of no pitch has 255 here, and is taken for a middle C.
    key: key > 127 ? 60 : key,
    correction: view.getInt8(at + 41),
    isCompressed: (type & 0x10) !== 0,
    isInRom: (type & 0x8000) !== 0,
  }
}

type Tables = [
  phdr: Table,
  pbag: Table,
  pgen: Table,
  inst: Table,
  ibag: Table,
  igen: Table,
  shdr: Table,
]

function recordsIn([
  phdr,
  pbag,
  pgen,
  inst,
  ibag,
  igen,
  shdr,
]: Tables): Records {
  const presetZones = zonesOf(pbag, pgen)
  const instrumentZones = zonesOf(ibag, igen)
  return {
    presets: Array.from({ length: phdr.count }, (_, index) => ({
      name: nameAt(phdr.view, index * phdr.size),
      program: phdr.view.getUint16(index * phdr.size + 20, true),
      bank: phdr.view.getUint16(index * phdr.size + 22, true),
      zones: zonesIn(presetZones, rangeOf(phdr, index, 24, pbag)),
    })),
    instruments: Array.from({ length: inst.count }, (_, index) =>
      zonesIn(instrumentZones, rangeOf(inst, index, NAME_BYTES, ibag)),
    ),
    samples: Array.from({ length: shdr.count }, (_, index) =>
      sampleAt(shdr, index),
    ),
  }
}

// The records of a file, and a number that stands for all that its tables say,
// the same for another copy of them.
export async function readRecords(
  file: Blob,
  chunks: Map<string, Chunk>,
): Promise<{ records: Records; hash: number }> {
  const tables = await Promise.all([
    tableOf(file, chunks, 'phdr', 38),
    tableOf(file, chunks, 'pbag', 4),
    tableOf(file, chunks, 'pgen', 4),
    tableOf(file, chunks, 'inst', 22),
    tableOf(file, chunks, 'ibag', 4),
    tableOf(file, chunks, 'igen', 4),
    tableOf(file, chunks, 'shdr', 46),
  ])
  const hashes = tables.map(({ view }) =>
    hashOfBytes(new Uint8Array(view.buffer)),
  )
  return { records: recordsIn(tables), hash: hashOf(hashes.join(' ')) }
}
