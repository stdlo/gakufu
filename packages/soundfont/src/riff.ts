// The chunks of a RIFF file, which a soundfont is, found without reading
// what they hold: a soundfont can be larger than the device's memory.

import { DAMAGED, SoundfontError } from './error.ts'

const HEADER_BYTES = 8
const NAME_BYTES = 4

// A chunk's name and where in the file its data is. A chunk that holds
// others, `RIFF` or `LIST`, goes by the name of what they are together.
export type Chunk = { name: string; from: number; to: number }

// The most chunks that one holds. The specification names some ten for each.
const MOST_CHUNKS = 100

const NOT_READ = 'The browser can’t read that file any more. Import it again.'

export async function bytesOf(
  file: Blob,
  from: number,
  to: number,
): Promise<DataView<ArrayBuffer>> {
  try {
    return new DataView(await file.slice(from, to).arrayBuffer())
  } catch (error) {
    // A file that was moved, changed, or deleted since it was chosen.
    throw new SoundfontError(NOT_READ, { cause: error })
  }
}

export function textAt(view: DataView, at: number, length: number): string {
  let text = ''
  for (let index = at; index < at + length; index += 1) {
    text += String.fromCharCode(view.getUint8(index))
  }
  return text
}

// A name as a file holds it, up to the zero that ends it.
export function nameIn(text: string): string {
  const [name = ''] = text.split('\0')
  return name.replaceAll(/\p{Cc}+/gu, ' ').trim()
}

async function chunkAt(file: Blob, at: number, end: number): Promise<Chunk> {
  if (at + HEADER_BYTES > end) throw new SoundfontError(DAMAGED)
  const view = await bytesOf(file, at, at + HEADER_BYTES + NAME_BYTES)
  const name = textAt(view, 0, NAME_BYTES)
  // A download that broke off can leave a file its full length, with nothing
  // in the rest of it.
  if (!/^[ -~]{4}$/.test(name)) throw new SoundfontError(DAMAGED)
  const from = at + HEADER_BYTES
  const to = from + view.getUint32(NAME_BYTES, true)
  if (to > end) throw new SoundfontError(DAMAGED)
  if (name !== 'RIFF' && name !== 'LIST') return { name, from, to }
  if (from + NAME_BYTES > to) throw new SoundfontError(DAMAGED)
  return {
    name: textAt(view, HEADER_BYTES, NAME_BYTES),
    from: from + NAME_BYTES,
    to,
  }
}

// Where the chunk after this one starts. One of odd length is followed by a
// zero for padding, but for the samples of an .sf3, which have none.
async function afterPadding(file: Blob, { from, to }: Chunk): Promise<number> {
  if ((to - from) % 2 === 0) return to
  const next = await bytesOf(file, to, to + 1)
  return next.byteLength === 1 && next.getUint8(0) === 0 ? to + 1 : to
}

// The chunks from one place in the file up to another, by their names. Of
// two with one name the first is meant.
export async function chunksIn(
  file: Blob,
  from: number,
  to: number,
): Promise<Map<string, Chunk>> {
  const chunks = new Map<string, Chunk>()
  let at = from
  for (let count = 0; at < to; count += 1) {
    if (count === MOST_CHUNKS) throw new SoundfontError(DAMAGED)
    const chunk = await chunkAt(file, at, to)
    if (!chunks.has(chunk.name)) chunks.set(chunk.name, chunk)
    at = await afterPadding(file, chunk)
  }
  return chunks
}
