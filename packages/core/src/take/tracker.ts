// Hears one line of notes in sound as it arrives: the pitch of each moment
// by YIN (de Cheveigné and Kawahara, 2002), and notes cut where the pitch
// moves to another semitone or stops. It knows one note at a time, and
// nothing of chords. A pitch played again with no silence between is
// heard as one note: a fall and rise in loudness does not tell it from a
// held note with vibrato.

export type Hearing = {
  // Samples a second.
  sampleRate: number
  // The lowest and the highest note listened for, as MIDI numbers.
  lowest: number
  highest: number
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
const CLEARER = 0.03
// Quieter than this share of the loudest moment so far is silence, and so
// is anything under the floor.
const SILENT_SHARE = 0.01
const SILENT_FLOOR = 0.0005
// A pitch stays with the note it was in until it is this many semitones
// from it, so a held note that wavers across the line between two
// semitones is not cut at each crossing.
const STAYS_WITHIN = 0.7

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

// Adds a note to those heard before it, as part of the last one where the
// two are one note.
function addNote(notes: HeardNote[], note: HeardNote): void {
  const last = notes.at(-1)
  if (!last) {
    notes.push(note)
    return
  }
  const gap = note.start - last.end
  if (last.midi === note.midi && gap < DROPOUT_SECONDS) {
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
  // The samples not yet measured, from the start of the next frame.
  readonly #pending: Float32Array
  #filled = 0
  // How far each lag is from repeating the frame, kept between frames to
  // spare the memory.
  readonly #difference: Float32Array
  // The pitch of each frame as a MIDI number, 0 for none.
  readonly #pitches: number[] = []
  // The loudest frame so far.
  #loudest = 0
  // The pitches heard so far, each as a turn of a circle that a semitone
  // goes once around, added up.
  readonly #tuning = { sine: 0, cosine: 0 }
  // How many frames have been cut into notes.
  #cut = 0
  #open: { start: number; midi: number } | undefined
  readonly #notes: HeardNote[] = []

  constructor({ sampleRate, lowest, highest }: Hearing) {
    this.#thinning = Math.max(1, Math.floor(sampleRate / WORKING_RATE))
    this.#sampleRate = sampleRate / this.#thinning
    this.#hop = Math.round(this.#sampleRate * FRAME_SECONDS)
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
  }

  // Takes in the next samples of the sound.
  hear(samples: Float32Array): void {
    for (const sample of samples) {
      this.#thinned.sum += sample
      this.#thinned.count += 1
      if (this.#thinned.count < this.#thinning) continue
      this.#pending[this.#filled] = this.#thinned.sum / this.#thinning
      this.#thinned = { sum: 0, count: 0 }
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
      addNote(notes, this.#noteOf(open, this.#cut))
    }
    return notes
  }

  // The time of a frame: the middle of the sound its pitch is measured
  // over.
  #timeOf(frame: number): number {
    return (frame * this.#hop + this.#window / 2) / this.#sampleRate
  }

  #noteOf(open: { start: number; midi: number }, end: number): HeardNote {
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

  // The semitone a pitch is in, counted from how the instrument is tuned:
  // an instrument a fifth of a semitone sharp has every note that much
  // above the semitones of A 440, and a note a little sharper still would
  // be taken for the next one up. The tuning is where the pitches heard so
  // far lie between semitones, on average.
  #semitoneOf(heard: number): number {
    const turn = 2 * Math.PI * heard
    this.#tuning.sine += Math.sin(turn)
    this.#tuning.cosine += Math.cos(turn)
    const sharp =
      Math.atan2(this.#tuning.sine, this.#tuning.cosine) / (2 * Math.PI)
    const midi = heard - sharp
    const before = this.#pitches.at(-1) ?? 0
    return Math.abs(midi - before) <= STAYS_WITHIN ? before : Math.round(midi)
  }

  // The pitch of the frame as a MIDI number with a fraction, if it has a
  // clear one.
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
    const at = (lag: number) => difference[lag] ?? 1
    // The lowest point of the dip a lag is in.
    const dipAt = (lag: number) => {
      let low = lag
      while (low < this.#maxLag && at(low + 1) < at(low)) low += 1
      while (low > this.#minLag && at(low - 1) < at(low)) low -= 1
      return low
    }
    let first = this.#minLag
    while (first <= this.#maxLag && at(first) >= CLEAR) first += 1
    if (first > this.#maxLag) return undefined
    let period = dipAt(first)
    if (period * 3 <= this.#maxLag) {
      const third = dipAt(period * 3)
      if (at(third) < at(period) - CLEARER) period = third
    }
    // The lowest point between the lags, from the curve through three.
    const [a, b, c] = [at(period - 1), at(period), at(period + 1)]
    const bend = a + c - 2 * b
    const shift = bend === 0 ? 0 : (a - c) / (2 * bend)
    return 69 + 12 * Math.log2(this.#sampleRate / (period + shift) / 440)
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

  // Cuts the frames whose pitch has settled into notes.
  #cutNotes(): void {
    for (; this.#cut + 2 < this.#pitches.length; this.#cut += 1) {
      const pitch = this.#settled(this.#cut)
      if (this.#open && pitch !== this.#open.midi) this.#close(this.#cut)
      if (!this.#open && pitch > 0) {
        this.#open = { start: this.#cut, midi: pitch }
      }
    }
  }

  #close(end: number): void {
    const open = this.#open
    this.#open = undefined
    if (open && end - open.start >= SHORTEST_NOTE) {
      addNote(this.#notes, this.#noteOf(open, end))
    }
  }
}
