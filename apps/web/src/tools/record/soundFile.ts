// A recording made elsewhere, read from a file on the device.

import { PlayInRefused } from '../../playInRefusal.ts'

const NOT_READ = 'That file has no sound this browser can read.'
// As hearing notes takes it, and small to keep.
const RATE = 22050

// The sound of a file as one channel, up to a number of seconds of it.
export async function soundInFile(
  file: File,
  longest: number,
): Promise<{
  samples: Float32Array<ArrayBuffer>
  rate: number
  isCut: boolean
}> {
  const context = new OfflineAudioContext(1, 1, RATE)
  const bytes = await file.arrayBuffer()
  const sound = await context.decodeAudioData(bytes).catch((error: unknown) => {
    throw new PlayInRefused(NOT_READ, { cause: error })
  })
  const length = Math.min(sound.length, longest * RATE)
  const samples = new Float32Array(length)
  for (let channel = 0; channel < sound.numberOfChannels; channel += 1) {
    const heard = sound.getChannelData(channel)
    for (let index = 0; index < length; index += 1) {
      samples[index] =
        (samples[index] ?? 0) + (heard[index] ?? 0) / sound.numberOfChannels
    }
  }
  return { samples, rate: RATE, isCut: length < sound.length }
}
