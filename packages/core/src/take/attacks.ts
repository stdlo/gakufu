// Finds where a note is sounded afresh, from how the level of the sound
// moves. The same pitch played twice with hardly a gap is one pitch to the
// tracker, and only its attack tells the second note from the first.

// How an instrument sounds a note: with the breath, stopped and let go by
// the tongue, or by striking or plucking a string.
export type Attack = 'blown' | 'struck'

// The level is measured this often, over at least three such steps.
const STEP_SECONDS = 64 / 22050
const FEWEST_STEPS = 3

// A tongued note stops and is back within a few hundredths of a second.
// Vibrato can fall as low, but takes its time to come back. So what counts
// is a rise of this share of the loudest level around it in this many
// steps, about 12 milliseconds, from as far under the level before it. A
// burst of breath over a note rises as fast, but from the note.
const BLOWN_RISE = 0.6
const BLOWN_RISE_STEPS = 4
const BLOWN_AROUND_STEPS = 20

// A string only dies away until it is struck again, which makes it this
// many times louder within this many steps.
const STRUCK_JUMP = 1.6
const STRUCK_JUMP_STEPS = 5
const STRUCK_BEFORE_STEPS = 3

// Two attacks are at least this far apart.
const APART_SECONDS = 0.08

export class AttackFinder {
  readonly #attack: Attack
  // How many samples a step has, and how many steps a level is taken over.
  readonly #step: number
  readonly #span: number
  readonly #apart: number
  // The mean square of each step so far, and the step being filled.
  readonly #steps: number[] = []
  #filling = { sum: 0, count: 0 }
  #lastSample = 0
  #last: number | undefined

  // `longestPeriod` is that of the lowest note listened for, in samples: a
  // level taken over less would rise and fall within each period.
  constructor(attack: Attack, sampleRate: number, longestPeriod: number) {
    this.#attack = attack
    this.#step = Math.round(sampleRate * STEP_SECONDS)
    this.#span =
      attack === 'struck'
        ? Math.max(FEWEST_STEPS, Math.ceil(longestPeriod / this.#step))
        : FEWEST_STEPS
    this.#apart = Math.round(APART_SECONDS / STEP_SECONDS)
  }

  // Takes in the next sample. When that shows an attack, gives the sample
  // it was at, counted from the first.
  hear(sample: number): number | undefined {
    // A string's high harmonics die first and are all back when it is
    // struck again, so its level is taken from how much the sound changes
    // between samples, in which they are louder.
    const heard = this.#attack === 'struck' ? sample - this.#lastSample : sample
    this.#lastSample = sample
    this.#filling.sum += heard * heard
    this.#filling.count += 1
    if (this.#filling.count < this.#step) return undefined
    this.#steps.push(this.#filling.sum / this.#step)
    this.#filling = { sum: 0, count: 0 }

    const at = this.#attack === 'blown' ? this.#tongued() : this.#struck()
    if (at === undefined) return undefined
    if (this.#last !== undefined && at - this.#last <= this.#apart) {
      return undefined
    }
    this.#last = at
    return at * this.#step
  }

  // The level over the steps that end with this one.
  #level(step: number): number {
    const steps = this.#steps.slice(
      Math.max(0, step + 1 - this.#span),
      step + 1,
    )
    return Math.sqrt(
      steps.reduce((sum, square) => sum + square, 0) / this.#span,
    )
  }

  #loudest(from: number, to: number): number {
    let loudest = 0
    for (let step = from; step <= to; step += 1) {
      loudest = Math.max(loudest, this.#level(step))
    }
    return loudest
  }

  // The step a tongued attack that has just been heard rose from.
  #tongued(): number | undefined {
    const now = this.#steps.length - 1
    const from = now - BLOWN_RISE_STEPS
    if (from < 0) return undefined
    const level = this.#level(from)
    const before = this.#loudest(Math.max(0, from - BLOWN_AROUND_STEPS), from)
    const around = Math.max(before, this.#loudest(from, now))
    const hasFallen = before - level > BLOWN_RISE * before
    const hasRisen = this.#level(now) - level > BLOWN_RISE * around
    return hasFallen && hasRisen ? from : undefined
  }

  // The step before a string that has just been heard struck.
  #struck(): number | undefined {
    const now = this.#steps.length - 1
    const from = now - STRUCK_JUMP_STEPS
    if (from < STRUCK_BEFORE_STEPS) return undefined
    const before = this.#loudest(from - STRUCK_BEFORE_STEPS, from)
    return this.#level(now) > before * STRUCK_JUMP ? from : undefined
  }
}
