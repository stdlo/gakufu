// Tones made up for the tests, with the overtones of a string.

export const RATE = 48_000

export type Tone = {
  // The frequency its fundamental sounds at.
  hertz: number
  // How strong each overtone is, from the fundamental on.
  strengths: number[]
  // How much higher than whole times the fundamental its overtones lie, as a
  // string's do the stiffer it is.
  stiffness?: number
  // Seconds after which the fundamental, and each of the others, is down to
  // about a third.
  rings?: number[]
  seconds: number
}

// The samples of a tone that is plucked at the start.
export function plucked(tone: Tone): Float32Array<ArrayBuffer> {
  const { hertz, strengths, stiffness = 0, rings = [], seconds } = tone
  const samples = new Float32Array(seconds * RATE)
  const first = hertz / Math.sqrt(1 + stiffness)
  for (const [index, strength] of strengths.entries()) {
    const times = index + 1
    const frequency = times * first * Math.sqrt(1 + stiffness * times * times)
    const ring = rings[index] ?? Infinity
    for (let at = 0; at < samples.length; at += 1) {
      const time = at / RATE
      const swell = Math.min(1, time / 0.003) * Math.exp(-time / ring)
      const turn = 2 * Math.PI * frequency * time + times
      samples[at] = (samples[at] ?? 0) + strength * swell * Math.sin(turn)
    }
  }
  return samples
}

// Noise, the same each time.
export function noise(loudness: number, seconds: number): Float32Array {
  let seed = 1
  return Float32Array.from({ length: seconds * RATE }, () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31
    return loudness * (seed / 2 ** 30 - 1)
  })
}

export function mixed(a: Float32Array, b: Float32Array): Float32Array {
  return a.map((sample, index) => sample + (b[index] ?? 0))
}
