// What an Ogg Vorbis file says of itself, read without decoding it: a few
// kilobytes can unpack to hours of silence, and a browser decodes it whole.

import { DAMAGED, SoundfontError } from './error.ts'
import { textAt } from './riff.ts'

// A page has a header of so many bytes, then the sizes of its segments, one
// byte each, and then the segments.
const PAGE_HEADER_BYTES = 27
// Where the file's first packet has these, after a page header and one size.
const CHANNELS_AT = 39
const RATE_AT = 40
const BLOCK_SIZES_AT = 56
const FIRST_PACKET_ENDS = 58

// How many packets the pages have, which have to follow one another to the
// file's end. A segment that is not full ends a packet.
function packetsIn(view: DataView): number {
  let packets = 0
  let at = 0
  while (at < view.byteLength) {
    const sizesAt = at + PAGE_HEADER_BYTES
    if (sizesAt > view.byteLength || textAt(view, at, 4) !== 'OggS') {
      throw new SoundfontError(DAMAGED)
    }
    // A page that starts a stream comes first, and one stream is all there is.
    const isStart = (view.getUint8(at + 5) & 2) !== 0
    const segments = view.getUint8(sizesAt - 1)
    if (isStart !== (at === 0) || sizesAt + segments > view.byteLength) {
      throw new SoundfontError(DAMAGED)
    }
    at = sizesAt + segments
    for (let index = 0; index < segments; index += 1) {
      const size = view.getUint8(sizesAt + index)
      if (size < 255) packets += 1
      at += size
    }
  }
  if (at > view.byteLength) throw new SoundfontError(DAMAGED)
  return packets
}

// How many samples a second the file was packed at, which need not be what the
// soundfont says, and the most frames it can unpack to, all channels counted.
export function vorbisIn(view: DataView): { rate: number; mostFrames: number } {
  const isVorbis =
    view.byteLength >= FIRST_PACKET_ENDS &&
    textAt(view, 0, 4) === 'OggS' &&
    textAt(view, 29, 6) === 'vorbis'
  if (!isVorbis) throw new SoundfontError(DAMAGED)
  // The longer of its two block sizes, as a power of two. A packet unpacks to
  // half a block at most.
  const longestBlock = 2 ** (view.getUint8(BLOCK_SIZES_AT) >> 4)
  return {
    rate: view.getUint32(RATE_AT, true),
    mostFrames:
      packetsIn(view) * (longestBlock / 2) * view.getUint8(CHANNELS_AT),
  }
}
