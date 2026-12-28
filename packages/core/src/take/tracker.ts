// Hears one line of notes in sound as it arrives: the pitch of each moment
// by YIN (de Cheveigné and Kawahara, 2002), and notes cut where the pitch
// moves to another semitone, stops, or is attacked again. It knows one
// note at a time, and nothing of chords.

import { AttackFinder, type Attack } from './attacks.ts'

export type Hearing = {
  // Samples a second.
  sampleRate: number
  // The lowest and the highest note listened for, as MIDI numbers.
  lowest: number
  highest: number
  attack: Attack
}

// A note as it was heard. Its times are seconds from the first sample.
export type HeardNote = { midi: number; start: number; end: number }

// The work grows with the square of the samples a second, and the notes
// of one line are found as well at half of what a sound card gives, so
// the samples are thinned to no fewer than this many a second.
const WORKING_RATE = 22050
// A pitch is looked for this often.
const FRAME_SECONDS = 256 / 22050
// The least sound a pitch is measured over. A low range takes more: three
// and a half periods of its lowest note.
const SHORTEST_WINDOW_SECONDS = 0.023
const PERIODS_IN_WINDOW = 3.5

// How far a moment of sound may be from repeating itself and still have a
// pitch: 0 is a pure tone and 1 is noise.
const CLEAR = 0.15
// A soft note can have a third harmonic louder than its fundamental. It
// then repeats nearly as well at a third of its period, which reads a
// twelfth too high, and repeats better by this much at the whole period.
const CLEARER = 0.05
// Quieter than this share of the loudest moment so far is silence, and so
// is anything under the floor.
const SILENT_SHARE = 0.01
const SILENT_FLOOR = 0.0005
// A pitch stays with the note it was in until it is this many semitones
// from it, so a held note that drifts across the line between two
// semitones is not cut at each crossing.
const STAYS_WITHIN = 0.7
// A pitch that has moved half a semitone in this many frames, about a
// thirtieth of a second, has stepped and not drifted, and stays only while
// it is hardly past that line: a semitone is often played narrow.
const STEP = 0.5
const STEP_FRAMES = 3
const STAYS_AFTER_STEP = 0.55
// How far the pitches heard have to agree on a tuning for it to be
// believed: 1 when each lies alike between its semitones, and 0 when they
// lie anywhere, as they do in a wide vibrato.
const AGREED = 0.3

// Fewer frames than this is not a note.
const SHORTEST_NOTE = 6

// A gap this short inside one pitch is the pitch lost for a moment, not
// the player stopping the note.
const DROPOUT_SECONDS = 0.05
// A note that speaks an octave off for a moment before it settles is one
// note, at the settled pitch.
const SLIP_SECONDS = 0.15
const SLIP_GAP_SECONDS = 0.06
const OCTAVE = 12

function hertz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

// A run of frames at one pitch, from the first of them, and whether it was
// attacked or only follows a pitch that was lost.
type Run = { start: number; midi: number; isAttacked: boolean }

// Adds a note to those heard before it, as part of the last one where the
// two are one note.
function addNote(
  notes: HeardNote[],
  note: HeardNote,
  isAttacked: boolean,
): void {
  const last = notes.at(-1)
  if (!last) {
    notes.push(note)
    return
  }
  const gap = note.start - last.end
  if (last.midi === note.midi && gap < DROPOUT_SECONDS && !isAttacked) {
    last.end = note.end
    return
  }
  const isSlip =
    last.end - last.start < SLIP_SECONDS &&
    Math.abs(note.midi - last.midi) === OCTAVE &&
    gap < SLIP_GAP_SECONDS
  if (isSlip) notes.pop()
  notes.push(isSlip ? { ...note, start: last.start } : note)
}

export class LineTracker {
  // How many samples that come in are averaged into one that is measured,
  // and the ones waiting for the rest of theirs.
  readonly #thinning: number
  #thinned = { sum: 0, count: 0 }
  // Samples a second, of those measured.
  readonly #sampleRate: number
  readonly #hop: number
  readonly #window: number
  readonly #minLag: number
  readonly #maxLag: number
  readonly #lowest: number
  readonly #highest: number
  readonly #attacks: AttackFinder
  // The samples not yet measured, from the start of the next frame.
  readonly #pending: Float32Array
  #filled = 0
  // How far each lag is from repeating the frame, kept between frames to
  // spare the memory.
  readonly #difference: Float32Array
  // The pitch of each frame as a MIDI number, 0 for none.
  readonly #pitches: number[] = []
  // Where the pitch was in the last few frames that had one, the oldest
  // first, before it was put in a semitone.
  #lately: number[] = []
  // The loudest frame so far.
  #loudest = 0
  // The pitches heard so far, each as a turn of a circle that a semitone
  // goes once around, added up.
  readonly #tuning = { sine: 0, cosine: 0, count: 0 }
  // How many frames have been cut into notes.
  #cut = 0
  #open: Run | undefined
  // The frames an attack was heard at.
  readonly #attacked: number[] = []
  readonly #notes: HeardNote[] = []

  constructor({ sampleRate, lowest, highest, attack }: Hearing) {
    this.#thinning = Math.max(1, Math.floor(sampleRate / WORKING_RATE))
    this.#sampleRate = sampleRate / this.#thinning
    this.#hop = Math.round(this.#sampleRate * FRAME_SECONDS)
    this.#lowest = lowest
    this.#highest = highest
    // Half a semitone past each end, so a note at the edge is still found.
    this.#minLag = Math.floor(this.#sampleRate / hertz(highest + 0.5))
    this.#maxLag = Math.ceil(this.#sampleRate / hertz(lowest - 0.5))
    this.#window = Math.ceil(
      Math.max(
        this.#sampleRate * SHORTEST_WINDOW_SECONDS,
        this.#maxLag * PERIODS_IN_WINDOW,
      ),
    )
    this.#pending = new Float32Array(this.#window + this.#maxLag + 2)
    this.#difference = new Float32Array(this.#maxLag + 2)
    this.#attacks = new AttackFinder(attack, this.#sampleRate, this.#maxLag)
  }

  // Takes in the next samples of the sound.
  hear(samples: Float32Array): void {
    for (const sample of samples) {
      this.#thinned.sum += sample
      this.#thinned.count += 1
      if (this.#thinned.count < this.#thinning) continue
      const thinned = this.#thinned.sum / this.#thinning
      this.#pending[this.#filled] = thinned
      this.#thinned = { sum: 0, count: 0 }
      const attack = this.#attacks.hear(thinned)
      if (attack !== undefined) this.#attacked.push(this.#frameAt(attack))
      this.#filled += 1
      if (this.#filled < this.#pending.length) continue
      this.#measure()
      this.#pending.copyWithin(0, this.#hop)
      this.#filled -= this.#hop
      this.#cutNotes()
    }
  }

  // The notes heard so far. The last may still be sounding, and may yet
  // turn out to be one note with what follows it.
  get notes(): HeardNote[] {
    const notes = this.#notes.map((note) => ({ ...note }))
    const open = this.#open
    if (open && this.#cut - open.start >= SHORTEST_NOTE) {
      addNote(notes, this.#noteOf(open, this.#cut), open.isAttacked)
    }
    return notes
  }

  // The time of a frame: the middle of the sound its pitch is measured
  // over.
  #timeOf(frame: number): number {
    return (frame * this.#hop + this.#window / 2) / this.#sampleRate
  }

  // The frame with a sample at the middle of its sound.
  #frameAt(sample: number): number {
    return Math.round((sample - this.#window / 2) / this.#hop)
  }

  #noteOf(open: Run, end: number): HeardNote {
    return {
      midi: open.midi,
      start: this.#timeOf(open.start),
      end: this.#timeOf(end),
    }
  }

  // Measures the frame at the start of the pending samples.
  #measure(): void {
    const samples = this.#pending
    let energy = 0
    for (let index = 0; index < this.#window; index += 1) {
      const sample = samples[index] ?? 0
      energy += sample * sample
    }
    const loudness = Math.sqrt(energy / this.#window)
    this.#loudest = Math.max(this.#loudest, loudness)
    const isSilent =
      loudness < SILENT_FLOOR || loudness < this.#loudest * SILENT_SHARE
    const heard = isSilent ? undefined : this.#pitch()
    this.#pitches.push(heard === undefined ? 0 : this.#semitoneOf(heard))
  }

  // The semitone a pitch is in, or 0 for one outside the range, which is
  // no note of the instrument. It is counted from how that is tuned:
  // an instrument a fifth of a semitone sharp has every note that much
  // above the semitones of A 440, and a note a little sharper still would
  // be taken for the next one up. The tuning is where the pitches heard so
  // far lie between semitones, on average, when they agree on one, and
  // A 440 when they don't.
  #semitoneOf(heard: number): number {
    const turn = 2 * Math.PI * heard
    this.#tuning.sine += Math.sin(turn)
    this.#tuning.cosine += Math.cos(turn)
    this.#tuning.count += 1
    const { sine, cosine, count } = this.#tuning
    const isAgreed = Math.hypot(sine, cosine) >= AGREED * count
    const sharp = isAgreed ? Math.atan2(sine, cosine) / (2 * Math.PI) : 0
    const midi = heard - sharp
    const before = this.#pitches.at(-1) ?? 0
    const moved = Math.abs(heard - (this.#lately[0] ?? heard))
    this.#lately = [...this.#lately, heard].slice(-STEP_FRAMES)
    const reach = moved >= STEP ? STAYS_AFTER_STEP : STAYS_WITHIN
    if (Math.abs(midi - before) <= reach) return before
    const semitone = Math.round(midi)
    const isInRange = semitone >= this.#lowest && semitone <= this.#highest
    return isInRange ? semitone : 0
  }

  // The bottom of the dip a lag is in: the period there, between the lags,
  // and how far the sound is from repeating itself at it. Both are from
  // the curve through the lowest lag and the two beside it.
  #dipAt(lag: number): { period: number; low: number } {
    const at = (near: number) => this.#difference[near] ?? 1
    let bottom = lag
    while (bottom < this.#maxLag && at(bottom + 1) < at(bottom)) bottom += 1
    while (bottom > 1 && at(bottom - 1) < at(bottom)) bottom -= 1
    const [a, b, c] = [at(bottom - 1), at(bottom), at(bottom + 1)]
    const bend = a + c - 2 * b
    if (bend === 0) return { period: bottom, low: b }
    const shift = (a - c) / (2 * bend)
    return { period: bottom + shift, low: b - ((a - c) * shift) / 4 }
  }

  // Whether the frame is a note over the range. It repeats at a lag too
  // short to be in it, and at every multiple of that one as well, which
  // reads as a note octaves lower that nobody played. A note in the range
  // with a loud harmonic does so too, but repeats better at its own period.
  #isOverRange(): boolean {
    const at = (lag: number) => this.#difference[lag] ?? 1
    for (let lag = 2; lag < this.#minLag; lag += 1) {
      if (at(lag) > at(lag - 1) || at(lag) > at(lag + 1)) continue
      const { period, low } = this.#dipAt(lag)
      if (low >= CLEAR) continue
      for (let many = 2 * period; many <= this.#maxLag; many += period) {
        if (many < this.#minLag) continue
        if (this.#dipAt(Math.round(many)).low < low - CLEARER) return false
      }
      return true
    }
    return false
  }

  // The pitch of the frame as a MIDI number with a fraction, if it has a
  // clear one that is not over the range.
  #pitch(): number | undefined {
    const samples = this.#pending
    const difference = this.#difference
    // Each lag's difference from the frame, as a share of the average
    // difference of the lags up to it.
    difference[0] = 1
    let running = 0
    for (let lag = 1; lag <= this.#maxLag + 1; lag += 1) {
      let sum = 0
      for (let index = 0; index < this.#window; index += 1) {
        const delta = (samples[index] ?? 0) - (samples[index + lag] ?? 0)
        sum += delta * delta
      }
      running += sum
      difference[lag] = running > 0 ? (sum * lag) / running : 1
    }
    if (this.#isOverRange()) return undefined
    let first = this.#minLag
    while (first <= this.#maxLag && (difference[first] ?? 1) >= CLEAR) {
      first += 1
    }
    if (first > this.#maxLag) return undefined
    let dip = this.#dipAt(first)
    if (dip.period * 3 <= this.#maxLag) {
      const third = this.#dipAt(Math.round(dip.period * 3))
      if (third.low < dip.low - CLEARER) dip = third
    }
    return 69 + 12 * Math.log2(this.#sampleRate / dip.period / 440)
  }

  // The pitch of a frame once the two frames after it are known: the
  // middle one of five, so a frame that disagrees with its neighbours is
  // a slip and not a note.
  #settled(frame: number): number {
    const around = this.#pitches
      .slice(Math.max(0, frame - 2), frame + 3)
      .toSorted((a, b) => a - b)
    return around[Math.floor(around.length / 2)] ?? 0
  }

  // Cuts the frames whose pitch has settled into notes. An attack in the
  // first moments of a note is that note's own.
  #cutNotes(): void {
    for (; this.#cut + 2 < this.#pitches.length; this.#cut += 1) {
      const pitch = this.#settled(this.#cut)
      const attack = this.#attacked.findLast((frame) => frame <= this.#cut)
      const since = attack === undefined ? Infinity : this.#cut - attack
      const open = this.#open
      const isAgain =
        open && since === 0 && this.#cut - open.start >= SHORTEST_NOTE
      if (open && (pitch !== open.midi || isAgain)) this.#close(this.#cut)
      if (!this.#open && pitch > 0) {
        const isAttacked = since < SHORTEST_NOTE
        this.#open = { start: this.#cut, midi: pitch, isAttacked }
      }
    }
  }

  #close(end: number): void {
    const open = this.#open
    this.#open = undefined
    if (open && end - open.start >= SHORTEST_NOTE) {
      addNote(this.#notes, this.#noteOf(open, end), open.isAttacked)
    }
  }
}
