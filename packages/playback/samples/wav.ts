// Cutting a recording down to what is served of it.

const HEADER_BYTES = 44
const BYTES_A_SAMPLE = 2

// How many bytes a cut of this many frames is.
export function cutBytes([from, to]: [number, number]): number {
  return HEADER_BYTES + (to - from) * BYTES_A_SAMPLE
}

// The chunk of a WAV file with this name: where its data starts, and how
// long it is.
function chunkOf(wav: Buffer, name: string): { at: number; size: number } {
  // The chunks follow the twelve bytes that say this is a WAV file.
  let at = 12
  while (at + 8 <= wav.length) {
    const size = wav.readUInt32LE(at + 4)
    if (wav.toString('latin1', at, at + 4) === name) return { at: at + 8, size }
    // A chunk of odd length is followed by a byte of padding.
    at += 8 + size + (size % 2)
  }
  throw new Error(`The file has no "${name}" chunk`)
}

// The frames of a 16-bit WAV file from one up to, but not at, another, with
// its channels mixed into one: a WAV file of its own, at the same rate.
export function cutWav(wav: Buffer, [from, to]: [number, number]): Buffer {
  const format = chunkOf(wav, 'fmt ')
  const channels = wav.readUInt16LE(format.at + 2)
  const rate = wav.readUInt32LE(format.at + 4)
  const bits = wav.readUInt16LE(format.at + 14)
  const data = chunkOf(wav, 'data')
  const frames = data.size / (channels * BYTES_A_SAMPLE)
  if (wav.readUInt16LE(format.at) !== 1 || bits !== 16) {
    throw new Error('The file is not 16-bit PCM')
  }
  if (from < 0 || to > frames || from >= to) {
    throw new Error(`The file has no frames ${from} to ${to}: it has ${frames}`)
  }
  const size = (to - from) * BYTES_A_SAMPLE
  const cut = Buffer.alloc(HEADER_BYTES + size)
  cut.write('RIFF', 0, 'latin1')
  cut.writeUInt32LE(HEADER_BYTES - 8 + size, 4)
  cut.write('WAVEfmt ', 8, 'latin1')
  cut.writeUInt32LE(16, 16)
  // PCM, one channel.
  cut.writeUInt16LE(1, 20)
  cut.writeUInt16LE(1, 22)
  cut.writeUInt32LE(rate, 24)
  cut.writeUInt32LE(rate * BYTES_A_SAMPLE, 28)
  cut.writeUInt16LE(BYTES_A_SAMPLE, 32)
  cut.writeUInt16LE(16, 34)
  cut.write('data', 36, 'latin1')
  cut.writeUInt32LE(size, 40)
  for (let frame = from; frame < to; frame += 1) {
    let sum = 0
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = (frame * channels + channel) * BYTES_A_SAMPLE
      sum += wav.readInt16LE(data.at + sample)
    }
    const mixed = Math.round(sum / channels)
    cut.writeInt16LE(mixed, HEADER_BYTES + (frame - from) * BYTES_A_SAMPLE)
  }
  return cut
}
