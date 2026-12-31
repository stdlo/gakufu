// Finds where a note is tongued afresh, from how the level of the sound
// moves. The same pitch played twice with hardly a gap is one pitch to the
// tracker, and only its attack tells the second note from the first.

// The level is measured this often, over this many such steps.
const STEP_SECONDS = 64 / 22050
const LEVEL_STEPS = 3

// A tongued note stops and is back within a few hundredths of a second.
// Vibrato can fall as low, but takes its time to come back. So what counts
// is a rise of this share of the loudest level around it in this many
// steps, about 12 milliseconds, from as far under the level before it. A
// burst of breath over a note rises as fast, but from the note.
const RISE = 0.6
const RISE_STEPS = 4
const AROUND_STEPS = 20

// Two attacks are at least this far apart.
const APART_SECONDS = 0.08

export class AttackFinder {
  // How many samples a step has, and how many steps two attacks are apart.
  readonly #step: number
  readonly #apart: number
  // The mean square of each step so far, and the step being filled.
  readonly #steps: number[] = []
  #filling = { sum: 0, count: 0 }
  #last: number | undefined

  constructor(sampleRate: number) {
    this.#step = Math.round(sampleRate * STEP_SECONDS)
    this.#apart = Math.round(APART_SECONDS / STEP_SECONDS)
  }

  // Takes in the next sample. When that shows an attack, gives the sample
  // it was at, counted from the first.
  hear(sample: number): number | undefined {
    this.#filling.sum += sample * sample
    this.#filling.count += 1
    if (this.#filling.count < this.#step) return undefined
    this.#steps.push(this.#filling.sum / this.#step)
    this.#filling = { sum: 0, count: 0 }

    const at = this.#tongued()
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
      Math.max(0, step + 1 - LEVEL_STEPS),
      step + 1,
    )
    return Math.sqrt(
      steps.reduce((sum, square) => sum + square, 0) / LEVEL_STEPS,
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
    const from = now - RISE_STEPS
    if (from < 0) return undefined
    const level = this.#level(from)
    const before = this.#loudest(Math.max(0, from - AROUND_STEPS), from)
    const around = Math.max(before, this.#loudest(from, now))
    const hasFallen = before - level > RISE * before
    const hasRisen = this.#level(now) - level > RISE * around
    return hasFallen && hasRisen ? from : undefined
  }
}
