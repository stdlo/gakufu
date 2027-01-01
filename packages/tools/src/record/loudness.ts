// How loud a recording is from moment to moment.

export const FRAME_SECONDS = 0.01

// How loud each hundredth of a second is. At some rates that is no whole number
// of samples, and each starts at the sample nearest to its own time, so that a
// late one is where the note it is part of is.
export function loudness(
  samples: Float32Array,
  sampleRate: number,
): Float32Array {
  const size = sampleRate * FRAME_SECONDS
  const loud = new Float32Array(Math.floor(samples.length / size))
  for (let frame = 0; frame < loud.length; frame += 1) {
    const from = Math.round(frame * size)
    const to = Math.round((frame + 1) * size)
    let energy = 0
    for (let index = from; index < to; index += 1) {
      const sample = samples[index] ?? 0
      energy += sample * sample
    }
    loud[frame] = Math.sqrt(energy / (to - from))
  }
  return loud
}
