// Making a recording of one note ready to be played as that note: its
// samples are cut to where the sound is, and for a held note a part of
// them is found that can go round for as long as the note is held.

// Before the sound starts a recording has silence, some of it added by
// the way the file was packed. The sound starts where it first reaches
// this share of its loudest.
const START_LEVEL = 0.02
// That much of the start is kept before it, for what leads up to it.
const LEAD_SECONDS = 0.002
// Past this long a struck or plucked note has all but died, and the rest
// of its recording would only take memory.
export const LONGEST_SECONDS = 8
// A recording that was cut short, by this or by whoever made it, fades
// out over this long, so it ends without a click.
const END_FADE_SECONDS = 0.25

function peakOf(samples: Float32Array): number {
  let peak = 0
  // Going through it by `for (const … of …)` takes ten times as long.
  for (let index = 0; index < samples.length; index += 1) {
    peak = Math.max(peak, Math.abs(samples[index] ?? 0))
  }
  return peak
}

// The recording from where its sound starts.
function fromStart(samples: Float32Array, rate: number): Float32Array {
  const loud = peakOf(samples) * START_LEVEL
  const first = samples.findIndex((value) => Math.abs(value) >= loud)
  const start = Math.max(0, first - Math.round(LEAD_SECONDS * rate))
  return samples.slice(start)
}

// A recording of a note that is struck or plucked and dies away: it is
// played once, from where its sound starts.
export function struck(recorded: Float32Array, rate: number): Float32Array {
  const samples = fromStart(recorded, rate).subarray(0, LONGEST_SECONDS * rate)
  fadeEnd(samples, rate)
  return samples
}

// Fades the last moments of a recording out, in place.
export function fadeEnd(samples: Float32Array, rate: number): void {
  const fade = Math.min(samples.length, Math.round(END_FADE_SECONDS * rate))
  for (let index = 0; index < fade; index += 1) {
    const at = samples.length - fade + index
    samples[at] = (samples[at] ?? 0) * (1 - (index + 1) / fade)
  }
}

// A held note is as loud as this once it has settled, whatever its
// recording was, so that the notes of an instrument recorded one by one
// are even.
export const HELD_LEVEL = 0.12
// The loudness of a recording is taken over windows this long.
const WINDOW_SECONDS = 0.02
// By this long after its start a blown note has settled.
const SETTLED_SECONDS = 0.3
// The part that goes round is at most this long: long enough that the
// ear doesn't hear it come round.
const LONGEST_ROUND_SECONDS = 1.5
// The end of the round is faded into what came before its start over
// this long, so the two join without a seam.
const JOIN_SECONDS = 0.08
// The start of the round is looked for within this long of where it
// would fall: two periods of the lowest note recorded, so that one whole
// period is always in reach.
const SEARCH_SECONDS = 0.008

export function loudness(
  samples: Float32Array,
  from: number,
  to: number,
): number {
  let squares = 0
  for (let index = from; index < to; index += 1) {
    squares += (samples[index] ?? 0) ** 2
  }
  return Math.sqrt(squares / (to - from))
}

// Where a held note stops being held: the end of the last window that is
// still at least half as loud as the note usually is.
function heldUntil(samples: Float32Array, rate: number): number {
  const size = Math.round(WINDOW_SECONDS * rate)
  const levels: number[] = []
  for (let from = 0; from + size <= samples.length; from += size) {
    levels.push(loudness(samples, from, from + size))
  }
  const settled = levels.slice(Math.round(SETTLED_SECONDS / WINDOW_SECONDS))
  const usual = settled.toSorted((a, b) => a - b)[settled.length >> 1] ?? 0
  return (levels.findLastIndex((level) => level >= usual / 2) + 1) * size
}

// How alike two stretches of the recording are, from -1 to 1.
function likeness(
  samples: Float32Array,
  one: number,
  other: number,
  length: number,
): number {
  let both = 0
  let ones = 0
  let others = 0
  for (let index = 0; index < length; index += 1) {
    const a = samples[one + index] ?? 0
    const b = samples[other + index] ?? 0
    both += a * b
    ones += a * a
    others += b * b
  }
  return both / Math.sqrt(ones * others || 1)
}

// A recording of a note that is blown and held, made to be held for any
// length: its samples up to the end of a part that can go round, and
// where that part starts. Going from the end back to the start is not
// heard, because the wave is at the same place in its cycle at both and
// the end has been faded into what led up to the start.
export function held(
  recorded: Float32Array,
  rate: number,
): { samples: Float32Array; roundFrom: number } {
  const whole = fromStart(recorded, rate)
  const join = Math.round(JOIN_SECONDS * rate)
  const search = Math.round(SEARCH_SECONDS * rate)
  const end = heldUntil(whole, rate) - join
  const earliest = Math.round(SETTLED_SECONDS * rate) + search
  const length = Math.min(
    Math.round(LONGEST_ROUND_SECONDS * rate),
    end - earliest,
  )
  if (length <= join) {
    throw new RangeError('The recording is too short to hold a note')
  }
  let roundFrom = end - length
  let most = -Infinity
  for (let start = end - length - search; start <= end - length; start += 1) {
    const alike = likeness(whole, start - join, end - join, join)
    if (alike > most) {
      most = alike
      roundFrom = start
    }
  }
  const samples = whole.slice(0, end)
  for (let index = 0; index < join; index += 1) {
    const share = (index + 1) / join
    const ending = samples[end - join + index] ?? 0
    const leading = samples[roundFrom - join + index] ?? 0
    samples[end - join + index] = ending * (1 - share) + leading * share
  }
  const level = loudness(samples, Math.round(SETTLED_SECONDS * rate), end)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = ((samples[index] ?? 0) * HELD_LEVEL) / level
  }
  return { samples, roundFrom }
}
