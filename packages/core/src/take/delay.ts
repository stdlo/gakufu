// How late a microphone hears what the speakers play. It is found by
// playing clicks at known times and looking for each in what was recorded
// meanwhile.

// A click is looked for up to this long after it was played, which must
// be less than the time between two clicks.
export const LONGEST_DELAY_SECONDS = 0.4
// A click is heard when it is this many times louder than the room was
// before the first one.
const OVER_THE_ROOM = 4

function peakOf(samples: Float32Array): number {
  return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)
}

// The seconds between a click being played and being heard: the middle
// one of what each click gives. Each `played` is seconds into the
// recording. Undefined when fewer than half of the clicks are heard, as
// with headphones on.
export function clickDelay(
  recorded: Float32Array,
  sampleRate: number,
  played: number[],
): number | undefined {
  const at = (seconds: number) => Math.round(seconds * sampleRate)
  const room = peakOf(recorded.subarray(0, at(played[0] ?? 0)))
  const delays = played.flatMap((time) => {
    const after = recorded.subarray(at(time), at(time + LONGEST_DELAY_SECONDS))
    const peak = peakOf(after)
    if (peak === 0 || peak < room * OVER_THE_ROOM) return []
    // A click starts where it first reaches half of its loudest.
    const start = after.findIndex((sample) => Math.abs(sample) >= peak / 2)
    return [start / sampleRate]
  })
  if (delays.length * 2 < played.length || delays.length === 0) return undefined
  return delays.toSorted((a, b) => a - b)[Math.floor(delays.length / 2)]
}
