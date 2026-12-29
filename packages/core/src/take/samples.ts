// The microphone's samples as they are handed over, a lot at a time.

// Takes samples, with the audio clock's time at the first of them.
export type SampleListener = (samples: Float32Array, time: number) => void

// A listener that hears every sample of the time it listens for. A busy
// device's audio thread hands over none for a while, and whoever listens
// tells the time of a sound by counting the samples before it: so the
// samples that were never handed over are handed on as silence.
export function withoutGaps(
  listener: SampleListener,
  sampleRate: number,
): SampleListener {
  // The audio clock's time right after the last samples handed on.
  let heardTo: number | undefined
  return (samples, time) => {
    const missed =
      heardTo === undefined ? 0 : Math.round((time - heardTo) * sampleRate)
    if (heardTo !== undefined && missed > 0) {
      listener(new Float32Array(missed), heardTo)
    }
    // The listener may hand the samples on to a worker, which leaves none
    // here to count.
    heardTo = time + samples.length / sampleRate
    listener(samples, time)
  }
}
