// What part of a take the time line shows: from which second, how large, and
// how high. It is kept apart from the page's own state, since it changes with
// every move of a finger.

import type { TakeNote } from '@gakufu/tools'

// The lane over the notes, where the time stands and the line is moved.
export const RULER = 30

const LEAST_ROW = 6
const MOST_ROW = 26
// How many semitones are shown beyond the highest and the lowest note, and how
// many at least.
const BEYOND = 3
const FEWEST = 16
// Pixels a second, at the most: a note of a tenth of a second is then a hand
// wide.
const MOST_A_SECOND = 1200
// How much of a take is shown when it is opened.
const OPENED_SECONDS = 8
// Where the line is put as the view turns to it, as a share of the width.
const TURNED_TO = 0.1

export class Viewport {
  width = 0
  height = 0
  // The second at the left edge, and how many pixels a second has.
  from = 0
  perSecond = 0
  // The highest pitch in sight, with a fraction of a semitone.
  top = 0
  #seconds = 1
  #pitches = { lowest: 60, highest: 60 }
  #listeners = new Set<() => void>()

  // Calls `listener` at each change. Returns what ends the calls.
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #tell(): void {
    this.from = Math.max(
      0,
      Math.min(this.#seconds - this.width / this.perSecond, this.from),
    )
    const { highest, lowest } = this.#pitches
    const rows = (this.height - RULER) / this.row
    // What is higher than all the notes need is spread over and under them.
    const spare = rows - (highest - lowest + 1)
    this.top =
      spare >= 0
        ? highest + spare / 2
        : Math.min(highest, Math.max(lowest - 1 + rows, this.top))
    for (const listener of this.#listeners) listener()
  }

  // How high a semitone is.
  get row(): number {
    const { highest, lowest } = this.#pitches
    const even = (this.height - RULER) / (highest - lowest + 1)
    return Math.max(LEAST_ROW, Math.min(MOST_ROW, even))
  }

  get seconds(): number {
    return this.#seconds
  }

  get #least(): number {
    return this.width / this.#seconds
  }

  // A take that is opened, or one whose notes have changed: what is shown
  // stays, and what is higher or lower than before is made room for.
  hold(notes: TakeNote[], seconds: number, isNew: boolean): void {
    const pitches = notes.map(({ midi }) => midi)
    const { lowest, highest } = isNew
      ? { lowest: Infinity, highest: -Infinity }
      : this.#pitches
    const low = Math.min(lowest, ...pitches.map((midi) => midi - BEYOND))
    const high = Math.max(highest, ...pitches.map((midi) => midi + BEYOND))
    const middle = Number.isFinite(low) ? (low + high) / 2 : 72
    const half = Math.max((high - low) / 2, FEWEST / 2) || FEWEST / 2
    this.#pitches = {
      lowest: Math.floor(middle - half),
      highest: Math.ceil(middle + half),
    }
    const last = notes.reduce((latest, { end }) => Math.max(latest, end), 0)
    this.#seconds = Math.max(1, seconds, last + 0.5)
    if (isNew) {
      this.from = 0
      this.perSecond = 0
      this.top = high
    }
    this.fit(this.width, this.height)
  }

  fit(width: number, height: number): void {
    const isFirst = this.perSecond === 0
    this.width = width
    this.height = height
    if (width === 0) return
    const wanted = isFirst ? width / OPENED_SECONDS : this.perSecond
    this.perSecond = Math.max(this.#least, wanted)
    this.#tell()
  }

  x(time: number): number {
    return (time - this.from) * this.perSecond
  }

  time(x: number): number {
    return this.from + x / this.perSecond
  }

  // The top edge of a pitch's row.
  y(midi: number): number {
    return RULER + (this.top - midi) * this.row
  }

  midi(y: number): number {
    return Math.ceil(this.top - (y - RULER) / this.row)
  }

  // Moves what is shown by so many pixels.
  pan(x: number, y: number): void {
    this.from -= x / this.perSecond
    this.top += y / this.row
    this.#tell()
  }

  // Makes the time line larger or smaller, round a place that stays.
  zoom(times: number, x = this.width / 2): void {
    const at = this.time(x)
    const wanted = this.perSecond * times
    this.perSecond = Math.max(this.#least, Math.min(MOST_A_SECOND, wanted))
    this.from = at - x / this.perSecond
    this.#tell()
  }

  // Brings a stretch of time, and a pitch, in sight, where they are not.
  show(start: number, end = start, midi?: number): void {
    const isSeen = start >= this.from && end <= this.time(this.width)
    if (!isSeen) this.from = start - (TURNED_TO * this.width) / this.perSecond
    if (midi !== undefined) {
      const rows = (this.height - RULER) / this.row
      this.top = Math.max(midi + 1, Math.min(midi + rows - 2, this.top))
    }
    this.#tell()
  }

  showFrom(time: number): void {
    this.from = time
    this.#tell()
  }
}
