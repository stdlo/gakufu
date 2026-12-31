// What a tuner shows of the pitches it hears: one that holds still while a
// note does, follows it as it is tuned, and stays a while after it has died
// away, long enough to look up from the peg.

import { centsBetween } from './cents.ts'
import type { Heard } from './pitch.ts'

// The middle one of the last few pitches is shown, so that a single one that is
// off, as when a finger brushes the string, moves nothing.
const MIDDLE_OF = 5
// Another note is shown once it is heard twice, this near to itself.
const SAME_NOTE_CENTS = 40
const SHOWN_AFTER_SECONDS = 4

export type Shown = {
  hertz: number
  // Whether the note sounds still, or is what was heard last.
  isSounding: boolean
}

export class Needle {
  #pitches: number[] = []
  // Another note than the one that is shown, heard once.
  #other: number | undefined
  #lastHeard = -Infinity

  // Takes what was heard at a time, in seconds, and gives what to show then.
  show(heard: Heard | undefined, time: number): Shown | undefined {
    const isNote = heard !== undefined && this.#take(heard)
    if (isNote) this.#lastHeard = time
    if (time - this.#lastHeard > SHOWN_AFTER_SECONDS) this.#pitches = []
    const hertz = this.#middle()
    return hertz === undefined
      ? undefined
      : { hertz, isSounding: heard !== undefined }
  }

  // Forgets what was heard, as when another string is picked.
  clear(): void {
    this.#pitches = []
    this.#other = undefined
  }

  // Whether what is heard is a note that is shown from now on.
  #take({ hertz, isNew }: Heard): boolean {
    const isNear = (note: number | undefined) =>
      note !== undefined &&
      Math.abs(centsBetween(note, hertz)) < SAME_NOTE_CENTS
    if (isNear(this.#middle())) {
      const before = isNew ? [] : this.#pitches
      this.#pitches = [...before, hertz].slice(-MIDDLE_OF)
      this.#other = undefined
      return true
    }
    if (this.#other === undefined || !isNear(this.#other)) {
      this.#other = hertz
      return false
    }
    this.#pitches = [this.#other, hertz]
    this.#other = undefined
    return true
  }

  #middle(): number | undefined {
    const sorted = this.#pitches.toSorted((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }
}
