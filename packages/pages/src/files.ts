// Cleaned pages as files: a PNG of sixteen grays, which is as fine as the
// edge of a printed line needs, and half the size of one of all grays.

import type { Gray } from './picture.ts'

// Rows of gray pixels packed as both a PNG and a PDF hold them.
export type Packed = {
  width: number
  height: number
  // For each pixel.
  bits: 4
  // Each row begins with how it is told from the one above, and all of it is
  // deflated.
  data: Uint8Array<ArrayBuffer>
}

// A row is given as what differs from the row above it: a stem and a barline
// then cost next to nothing.
const FROM_ABOVE = 2

async function deflated(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function sixteenGrays(page: Gray): Promise<Packed> {
  const { width, height, data } = page
  const rowBytes = Math.ceil(width / 2)
  const rows = new Uint8Array((rowBytes + 1) * height)
  const above = new Uint8Array(rowBytes)
  for (let y = 0; y < height; y += 1) {
    const start = y * (rowBytes + 1)
    rows[start] = FROM_ABOVE
    // Two pixels to a byte. Only white is white: the faintest line stays.
    const grayAt = (x: number) => {
      const light = x < width ? (data[y * width + x] ?? 0) : 0
      return light === 255 ? 15 : Math.min(14, Math.round(light / 17))
    }
    for (let at = 0; at < rowBytes; at += 1) {
      const value = (grayAt(at * 2) << 4) | grayAt(at * 2 + 1)
      rows[start + 1 + at] = value - (above[at] ?? 0)
      above[at] = value
    }
  }
  return { width, height, bits: 4, data: await deflated(rows) }
}

const CRCS = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  return value
})

function chunk(name: string, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(body.length + 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, body.length)
  bytes.set(new TextEncoder().encode(name), 4)
  bytes.set(body, 8)
  let crc = 0xffffffff
  for (const byte of bytes.subarray(4, body.length + 8)) {
    crc = (CRCS[(crc ^ byte) & 255] ?? 0) ^ (crc >>> 8)
  }
  view.setUint32(body.length + 8, crc ^ 0xffffffff)
  return bytes
}

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function pngOf(picture: Packed): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, picture.width)
  view.setUint32(4, picture.height)
  header[8] = picture.bits
  const parts = [
    Uint8Array.from(PNG_START),
    chunk('IHDR', header),
    chunk('IDAT', picture.data),
    chunk('IEND', new Uint8Array()),
  ]
  return joined(parts)
}

export function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}
