// A recording as it is kept, and as it is drawn.

// As many samples a second as hearing notes takes. A sound card gives twice as
// many or more, which would take twice the room.
const LEAST_RATE = 22050

// Averages every few samples that come in to one, and gives them as whole
// numbers of 16 bits, a lot at a time.
export class Thinner {
  readonly rate: number
  readonly #every: number
  readonly #lot: Int16Array<ArrayBuffer>
  readonly #give: (lot: Int16Array<ArrayBuffer>) => void
  #sum = 0
  #count = 0
  #filled = 0

  // `give` is handed about a second of samples at a time.
  constructor(
    sampleRate: number,
    give: (lot: Int16Array<ArrayBuffer>) => void,
  ) {
    this.#every = Math.max(1, Math.floor(sampleRate / LEAST_RATE))
    this.rate = sampleRate / this.#every
    this.#lot = new Int16Array(Math.round(this.rate))
    this.#give = give
  }

  hear(samples: Float32Array): void {
    for (const sample of samples) {
      this.#sum += sample
      this.#count += 1
      if (this.#count < this.#every) continue
      const level = Math.max(-1, Math.min(1, this.#sum / this.#every))
      this.#lot[this.#filled] = Math.round(level * 32767)
      this.#sum = 0
      this.#count = 0
      this.#filled += 1
      if (this.#filled === this.#lot.length) this.end()
    }
  }

  // Gives what has come since the last lot.
  end(): void {
    const lot = this.#lot.slice(0, this.#filled)
    // Whoever is given the last lot there is room for ends it from there.
    this.#filled = 0
    if (lot.length > 0) this.#give(lot)
  }
}

// How many times a second the height of a wave is kept for drawing it.
export const PEAKS_A_SECOND = 100

// How far the wave goes in each hundredth of a second, as a share of the
// loudest there is.
export function peaksOf(samples: Float32Array, rate: number): Float32Array {
  const size = rate / PEAKS_A_SECOND
  const peaks = new Float32Array(Math.ceil(samples.length / size))
  samples.forEach((sample, index) => {
    const at = Math.floor(index / size)
    peaks[at] = Math.max(peaks[at] ?? 0, Math.abs(sample))
  })
  const loudest = peaks.reduce((most, peak) => Math.max(most, peak), 0)
  return loudest > 0 ? peaks.map((peak) => peak / loudest) : peaks
}
