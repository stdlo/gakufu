// The discrete Fourier transform of a power of two of samples, in place.

export class Fourier {
  readonly size: number
  readonly #cosine: Float64Array
  readonly #sine: Float64Array

  constructor(size: number) {
    if (!Number.isInteger(Math.log2(size))) {
      throw new RangeError(`${size} is no power of two`)
    }
    this.size = size
    const turn = (_: number, index: number) => (2 * Math.PI * index) / size
    const turns = Float64Array.from({ length: size / 2 }, turn)
    this.#cosine = turns.map(Math.cos)
    this.#sine = turns.map(Math.sin)
  }

  // Takes the numbers `real + i imaginary` to their transform.
  transform(real: Float64Array, imaginary: Float64Array): void {
    this.#reorder(real, imaginary)
    for (let half = 1; half < this.size; half *= 2) {
      const step = this.size / (2 * half)
      for (let start = 0; start < this.size; start += 2 * half) {
        for (let index = 0; index < half; index += 1) {
          const even = start + index
          const odd = even + half
          const cosine = this.#cosine[index * step] ?? 0
          const sine = this.#sine[index * step] ?? 0
          const oddReal = real[odd] ?? 0
          const oddImaginary = imaginary[odd] ?? 0
          const turnedReal = oddReal * cosine + oddImaginary * sine
          const turnedImaginary = oddImaginary * cosine - oddReal * sine
          const evenReal = real[even] ?? 0
          const evenImaginary = imaginary[even] ?? 0
          real[even] = evenReal + turnedReal
          imaginary[even] = evenImaginary + turnedImaginary
          real[odd] = evenReal - turnedReal
          imaginary[odd] = evenImaginary - turnedImaginary
        }
      }
    }
  }

  // Puts each number where the bits of its place are the other way round, which
  // the passes over ever longer halves start from.
  #reorder(real: Float64Array, imaginary: Float64Array): void {
    let to = 0
    for (let from = 0; from < this.size; from += 1) {
      if (to > from) {
        for (const numbers of [real, imaginary]) {
          const moved = numbers[from] ?? 0
          numbers[from] = numbers[to] ?? 0
          numbers[to] = moved
        }
      }
      let bit = this.size / 2
      while (to >= bit && bit >= 1) {
        to -= bit
        bit /= 2
      }
      to += bit
    }
  }
}
