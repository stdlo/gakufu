// Brings a recording to the model's sample rate. A browser's own audio
// thread could do it, but a worker has no audio context, so it is done
// here: each new sample is a weighted sum of the old ones around it, with
// the weights of a low-pass filter that keeps what the new rate can hold.

import { SAMPLE_RATE } from './windows.ts'

// How many of the filter's zero crossings are summed on each side,
const CROSSINGS = 16
// and how finely the filter is tabled between two samples.
const STEPS = 64

// The filter, a sinc under a Hann window, from its middle to one side.
function filterTable(): Float32Array {
  const table = new Float32Array(CROSSINGS * STEPS + 1)
  for (let index = 0; index < table.length; index += 1) {
    const x = index / STEPS
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
    table[index] = sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / CROSSINGS))
  }
  return table
}

// The samples of one channel at `rate` samples a second, at the model's
// rate. `onProgress` is told how much is done, from 0 to 1, before each
// second of the recording.
export function resampled(
  samples: Float32Array,
  rate: number,
  onProgress: (share: number) => void,
): Float32Array {
  if (rate === SAMPLE_RATE) return samples
  const table = filterTable()
  const step = rate / SAMPLE_RATE
  // Going to a lower rate, the filter is stretched to cut off at the new
  // rate's highest pitch, and made that much weaker to keep the loudness.
  const cutoff = Math.min(1, SAMPLE_RATE / rate)
  const reach = CROSSINGS / cutoff
  const result = new Float32Array(
    Math.floor((samples.length * SAMPLE_RATE) / rate),
  )
  for (let index = 0; index < result.length; index += 1) {
    if (index % SAMPLE_RATE === 0) onProgress(index / result.length)
    const middle = index * step
    const first = Math.max(0, Math.ceil(middle - reach))
    const last = Math.min(samples.length - 1, Math.floor(middle + reach))
    let sum = 0
    for (let at = first; at <= last; at += 1) {
      const place = Math.abs(at - middle) * cutoff * STEPS
      const below = Math.floor(place)
      const low = table[below] ?? 0
      const high = table[below + 1] ?? 0
      sum += (samples[at] ?? 0) * (low + (high - low) * (place - below))
    }
    result[index] = sum * cutoff
  }
  return result
}
