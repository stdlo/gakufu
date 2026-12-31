// Reads the pitch of one note at a time to a small part of a cent, for tuning
// by. Which note it is comes from how far the sound is from repeating itself
// (Boersma, 1993), which finds a low string whose fundamental a phone's
// microphone hardly hears. How far off it is comes from the overtones, each of
// them measured by itself.

import { centsBetween } from './cents.ts'
import { Fourier } from './fourier.ts'
import { fundamentalOf, type Partial } from './partials.ts'

// The notes that are listened for go from under a piano's lowest key to over
// its highest.
const LOWEST_HERTZ = 25
const HIGHEST_HERTZ = 4500

// A pitch is measured over about this much sound, in which the overtones of a
// piano's lowest string are just told apart, and this often.
const WINDOW_SECONDS = 0.17
const FRAMES_IN_WINDOW = 4
// More samples a second than this are averaged down.
const HIGHEST_RATE = 48_000

// Quieter than this share of the loudest moment lately is silence, and so is
// anything under the floor. What was loud counts for half as much this many
// seconds later, so that a knock is soon forgotten.
const SILENT_SHARE = 0.01
const SILENT_FLOOR = 0.0005
const FORGOTTEN_SECONDS = 2
// How much of a sound has to come again after one turn of it: 1 is all of it,
// as in a pure tone, and noise has next to nothing.
const CLEAR = 0.75
// A sound that comes again after one turn does so after two and three turns as
// well, and sometimes a hair better. The first that is this near the best is
// the turn,
const NEAR_BEST = 0.9
// but where the second or the third overtone is far louder than the rest, it
// nearly comes again after a half or a third of a turn, and better by this much
// after the whole.
const CLEARER = 0.05
// The note that sounds gives way to a lower one only once its own turn is no
// longer this near the best: other strings that ring along, and noise under a
// string that dies away, come together again after a few of its turns.
const STILL_NEAR = 0.8

// A sound that is this many times as loud as a moment ago is struck anew.
const STRUCK_ANEW = 1.6
// As a string dies away, what is left of it may be one overtone. That is a note
// of its own only where it has grown by this much, in power, since the string
// was last heard whole.
const GROWN = 2
const SAME_NOTE_CENTS = 40

// What is as strong as this many times the hiss is no hiss, which is told from
// every so many of the frequencies.
const OVER_HISS = 30
const HISS_STEP = 16
// How steeply the power, as a logarithm, may fall away to both sides of a
// frequency. The window gives each frequency narrow ripples beside it, which
// fall steeper, and are no overtones.
const STEEPEST = -1.3

// A pitch that was heard, and whether it is another note than a moment ago, or
// the same one struck again.
export type Heard = { hertz: number; isNew: boolean }

export class PitchReader {
  // Told of each moment of sound: its pitch, or nothing where it has none.
  readonly #onHeard: (heard: Heard | undefined) => void
  readonly #thinning: number
  readonly #rate: number
  readonly #window: Float64Array
  readonly #fourier: Fourier
  // How much the window alone takes from each lag.
  readonly #windowRepeats: Float64Array
  // The last samples, round and round, and how many are new since the last
  // moment that was read.
  readonly #samples: Float32Array
  #at = 0
  #fresh = 0
  #thinned = { sum: 0, count: 0 }
  readonly #real: Float64Array
  readonly #imaginary: Float64Array
  readonly #power: Float64Array
  // How strong the hiss under the note is, at any one frequency.
  #hiss = 0
  // The pitch of the note that sounds, and the power at each frequency when it
  // was last heard whole.
  #note: number | undefined
  readonly #whole: Float64Array
  #loudness = 0
  #loudest = 0

  constructor(sampleRate: number, onHeard: (heard: Heard | undefined) => void) {
    this.#onHeard = onHeard
    this.#thinning = Math.max(1, Math.round(sampleRate / HIGHEST_RATE))
    this.#rate = sampleRate / this.#thinning
    const size = 2 ** Math.round(Math.log2(this.#rate * WINDOW_SECONDS))
    this.#samples = new Float32Array(size)
    this.#window = Float64Array.from(
      { length: size },
      (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (index + 0.5)) / size),
    )
    this.#fourier = new Fourier(2 * size)
    this.#real = new Float64Array(2 * size)
    this.#imaginary = new Float64Array(2 * size)
    this.#power = new Float64Array(2 * size)
    this.#whole = new Float64Array(size)
    this.#real.set(this.#window)
    this.#windowRepeats = this.#repeats()
  }

  hear(samples: Float32Array): void {
    for (const sample of samples) {
      this.#thinned.sum += sample
      this.#thinned.count += 1
      if (this.#thinned.count < this.#thinning) continue
      this.#samples[this.#at] = this.#thinned.sum / this.#thinning
      this.#thinned = { sum: 0, count: 0 }
      this.#at = (this.#at + 1) % this.#samples.length
      this.#fresh += 1
      if (this.#fresh < this.#samples.length / FRAMES_IN_WINDOW) continue
      this.#fresh = 0
      this.#onHeard(this.#read())
    }
  }

  #read(): Heard | undefined {
    const size = this.#samples.length
    let sum = 0
    for (const sample of this.#samples) sum += sample
    const mean = sum / size
    let energy = 0
    this.#real.fill(0)
    this.#imaginary.fill(0)
    for (let index = 0; index < size; index += 1) {
      const sample = (this.#samples[(this.#at + index) % size] ?? 0) - mean
      energy += sample * sample
      this.#real[index] = sample * (this.#window[index] ?? 0)
    }
    const loudnessBefore = this.#loudness
    this.#loudness = Math.sqrt(energy / size)
    const seconds = size / FRAMES_IN_WINDOW / this.#rate
    const kept = this.#loudest * 0.5 ** (seconds / FORGOTTEN_SECONDS)
    this.#loudest = Math.max(kept, this.#loudness)
    const isSilent =
      this.#loudness < Math.max(SILENT_FLOOR, this.#loudest * SILENT_SHARE)
    if (isSilent || this.#loudness > loudnessBefore * STRUCK_ANEW) {
      this.#note = undefined
    }
    if (isSilent) return undefined
    const turn = this.#turn(this.#repeats())
    this.#hiss = this.#middlePower()
    if (turn === undefined) return undefined
    const before = this.#note
    const heard = this.#rate / turn
    const isLeft = before !== undefined && this.#isLeftOf(before, heard)
    const hertz = this.#fundamental(isLeft ? before : heard)
    if (hertz === undefined) return undefined
    if (!isLeft) this.#whole.set(this.#power.subarray(0, size))
    this.#note = hertz
    const isSame =
      before !== undefined &&
      Math.abs(centsBetween(before, hertz)) < SAME_NOTE_CENTS
    return { hertz, isNew: !isSame }
  }

  // How much of what is in `#real` comes again after each lag, with its power
  // at each frequency left in `#power`.
  #repeats(): Float64Array {
    const real = this.#real
    const imaginary = this.#imaginary
    this.#fourier.transform(real, imaginary)
    for (let index = 0; index < real.length; index += 1) {
      const [x = 0, y = 0] = [real[index], imaginary[index]]
      this.#power[index] = x * x + y * y
    }
    real.set(this.#power)
    imaginary.fill(0)
    this.#fourier.transform(real, imaginary)
    const whole = real[0] ?? 1
    return real.slice(0, real.length / 2).map((lag) => lag / whole)
  }

  // The middle one of the powers, of which a note has only a few high ones.
  #middlePower(): number {
    const powers = this.#power
      .subarray(0, this.#power.length / 2)
      .filter((_, index) => index % HISS_STEP === 0)
      .sort()
    return powers[powers.length / 2] ?? 0
  }

  // How many samples one turn of the sound takes.
  #turn(repeats: Float64Array): number | undefined {
    const at = (lag: number) =>
      (repeats[lag] ?? 0) / (this.#windowRepeats[lag] ?? 1)
    const last = Math.ceil(this.#rate / LOWEST_HERTZ)
    // Sound swings to both sides, so no turn of it is over before what comes
    // again has been less than nothing.
    let first = 1
    while (first < last && at(first) > 0) first += 1
    first = Math.max(first, Math.floor(this.#rate / HIGHEST_HERTZ))
    const peaks: { lag: number; height: number }[] = []
    let best = 0
    for (let lag = first; lag <= last; lag += 1) {
      const [before, here, after] = [at(lag - 1), at(lag), at(lag + 1)]
      if (here < CLEAR * NEAR_BEST || here < before || here <= after) continue
      const bend = before + after - 2 * here
      const shift = (before - after) / (2 * bend)
      const height = here - ((before - after) * shift) / 4
      peaks.push({ lag: lag + shift, height })
      best = Math.max(best, height)
    }
    if (best < CLEAR) return undefined
    const isTurn = (lag: number, turn: number) =>
      Math.abs(centsBetween(turn, lag)) < SAME_NOTE_CENTS
    const near = peaks.find(({ height }) => height >= best * NEAR_BEST)
    if (!near) return undefined
    const { lag: turn } =
      peaks.find(
        ({ lag, height }) =>
          height > near.height + CLEARER &&
          (isTurn(lag, 2 * near.lag) || isTurn(lag, 3 * near.lag)),
      ) ?? near
    const before = this.#rate / (this.#note ?? Infinity)
    const isStill =
      before < turn &&
      peaks.some(
        ({ lag, height }) => isTurn(lag, before) && height >= best * STILL_NEAR,
      )
    return isStill ? before : turn
  }

  // Whether a pitch is only an overtone that is left of the note before.
  #isLeftOf(note: number, hertz: number): boolean {
    const times = Math.round(hertz / note)
    if (times < 2) return false
    if (Math.abs(centsBetween(note * times, hertz)) > SAME_NOTE_CENTS) {
      return false
    }
    const near = Math.round((hertz * this.#power.length) / this.#rate)
    const powerIn = (powers: Float64Array) =>
      Math.max(...powers.subarray(near - 2, near + 3))
    return powerIn(this.#power) < powerIn(this.#whole) * GROWN
  }

  #fundamental(hertz: number): number | undefined {
    return fundamentalOf(hertz, (from, to) => this.#peak(from, to))
  }

  // The loudest single frequency between two.
  #peak(from: number, to: number): Partial | undefined {
    const step = this.#rate / this.#power.length
    const last = Math.min(Math.floor(to / step), this.#power.length / 2 - 2)
    let top = Math.max(1, Math.ceil(from / step))
    for (let index = top; index <= last; index += 1) {
      if ((this.#power[index] ?? 0) > (this.#power[top] ?? 0)) top = index
    }
    const height = (index: number) =>
      Math.log(this.#power[index] || Number.MIN_VALUE)
    const [a, b, c] = [height(top - 1), height(top), height(top + 1)]
    // The edge of a louder one beside them is no peak.
    if (b < a || b < c || Math.exp(b) < this.#hiss * OVER_HISS) return undefined
    const bend = a + c - 2 * b
    if (bend < STEEPEST) return undefined
    const shift = (a - c) / (2 * bend)
    return { hertz: (top + shift) * step, power: Math.exp(b) }
  }
}
