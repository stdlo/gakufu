// What a preset plays for a note. A preset is made of instruments and an
// instrument of samples, each in a zone that says for which keys and for how
// hard a strike it is, and each zone sets how it is played. Here they are
// brought together into layers: every layer whose keys and strengths a note is
// in sounds for it.

import { MIDDLE_C } from '@gakufu/core'
import { DAMAGED, IN_A_CHIP, SoundfontError } from './error.ts'
import type {
  Generators,
  PresetRecord,
  Records,
  SampleRecord,
} from './records.ts'

// From the lowest to the highest, both included.
export type Range = { from: number; to: number }

// How the loudness of a note goes, from its start: silence, a rise to full, a
// time at full, a fall by so many decibels, and once it is let go a fall to
// nothing. The two falls are given as the seconds that all 100 decibels take.
export type Envelope = {
  delay: number
  attack: number
  hold: number
  decay: number
  sustain: number
  release: number
}

export type Layer = {
  keys: Range
  velocities: Range
  // What it is played from: one recording, or several that are played as one,
  // such as the left and the right of a piano.
  samples: SampleRecord[]
  // In frames from the start of the recording: where it is played from, how
  // far, and what is gone round while the note is held.
  from: number
  to: number
  round?: { from: number; to: number }
  // How many cents above its own pitch the recording is played for a middle C,
  // and how many more for each key above that.
  cents: number
  centsAKey: number
  // How many decibels softer than it was recorded.
  attenuation: number
  envelope: Envelope
  // How many times longer the time at full and the fall after it are for each
  // key below middle C, as powers of two.
  holdAKey: number
  decayAKey: number
}

// The numbers of the generators that are read.
const START = 0
const END = 1
const LOOP_START = 2
const LOOP_END = 3
const START_COARSE = 4
const END_COARSE = 12
const DELAY = 33
const ATTACK = 34
const HOLD = 35
const DECAY = 36
const SUSTAIN = 37
const RELEASE = 38
const HOLD_A_KEY = 39
const DECAY_A_KEY = 40
const INSTRUMENT = 41
const KEYS = 43
const VELOCITIES = 44
const LOOP_START_COARSE = 45
const ATTENUATION = 48
const LOOP_END_COARSE = 50
const SEMITONES = 51
const CENTS = 52
const SAMPLE = 53
const LOOPS = 54
const CENTS_A_KEY = 56
const ROOT_KEY = 58

// The most zones a preset may have, its instruments' counted each time it
// names one. The largest sound of the soundfonts in common use has some two
// thousand.
const MOST_ZONES = 20_000
const TOO_MANY_PARTS = 'This sound has too many parts. Choose another.'
// A coarse offset counts in as many frames.
const COARSE = 32768
// The shortest time a file can give, 1 ms, which is also what one that gives
// none means.
const SHORTEST = -12000
// From the least to the most that the specification lets each of these be. What
// an instrument and a preset set is held to it once they are added.
const RANGES = new Map<number, Range>([
  [DELAY, { from: SHORTEST, to: 5000 }],
  [ATTACK, { from: SHORTEST, to: 8000 }],
  [HOLD, { from: SHORTEST, to: 5000 }],
  [DECAY, { from: SHORTEST, to: 8000 }],
  [SUSTAIN, { from: 0, to: 1440 }],
  [RELEASE, { from: SHORTEST, to: 8000 }],
  [HOLD_A_KEY, { from: -1200, to: 1200 }],
  [DECAY_A_KEY, { from: -1200, to: 1200 }],
  [ATTENUATION, { from: 0, to: 1440 }],
  [SEMITONES, { from: -120, to: 120 }],
  // A file in tune can have both ends of this at once: up to 99 cents from the
  // instrument and as many from the preset.
  [CENTS, { from: -198, to: 198 }],
  [CENTS_A_KEY, { from: 0, to: 1200 }],
])

// The zones that play something, each with what the first zone sets for all of
// them, when that one plays nothing itself.
function playing(zones: Generators[], what: number): Generators[] {
  const [first] = zones
  const all = first && !first.has(what) ? first : undefined
  return zones
    .filter((zone) => zone.has(what))
    .map((zone) => (all ? new Map([...all, ...zone]) : zone))
}

// A range is two bytes, the lower end first.
function rangeOf(zone: Generators, what: number): Range {
  const both = zone.get(what)
  if (both === undefined) return { from: 0, to: 127 }
  return { from: both & 0xff, to: (both >> 8) & 0xff }
}

function overlap(one: Range, other: Range): Range {
  return {
    from: Math.max(one.from, other.from),
    to: Math.min(one.to, other.to),
  }
}

function secondsOf(timecents: number): number {
  return 2 ** (timecents / 1200)
}

function layerOf(
  { samples }: Records,
  preset: Generators,
  zone: Generators,
): Layer {
  const sample = samples[zone.get(SAMPLE) ?? 0]
  if (!sample) throw new SoundfontError(DAMAGED)
  if (sample.isInRom) throw new SoundfontError(IN_A_CHIP)
  // What the instrument sets stands in place of what is usual, and what the
  // preset sets is added to it.
  const set = (what: number, usual = 0) => {
    const { from, to } = RANGES.get(what) ?? { from: -Infinity, to: Infinity }
    const both = (zone.get(what) ?? usual) + (preset.get(what) ?? 0)
    return Math.min(to, Math.max(from, both))
  }
  // What only an instrument can set.
  const own = (what: number, coarse: number) =>
    (zone.get(what) ?? 0) + (zone.get(coarse) ?? 0) * COARSE
  const base = sample.isCompressed ? 0 : sample.from
  const round = {
    from: sample.loopFrom - base + own(LOOP_START, LOOP_START_COARSE),
    to: sample.loopTo - base + own(LOOP_END, LOOP_END_COARSE),
  }
  // A third way, 3, goes round until the key is let go and then plays the rest
  // of the recording, which is played here as going round to the end.
  const goesRound = [1, 3].includes((zone.get(LOOPS) ?? 0) & 3)
  const rootKey = zone.get(ROOT_KEY) ?? -1
  const centsAKey = set(CENTS_A_KEY, 100)
  const tuning = set(SEMITONES) * 100 + set(CENTS) + sample.correction
  const root = rootKey < 0 ? sample.key : rootKey
  return {
    keys: overlap(rangeOf(preset, KEYS), rangeOf(zone, KEYS)),
    velocities: overlap(rangeOf(preset, VELOCITIES), rangeOf(zone, VELOCITIES)),
    samples: [sample],
    from: Math.max(0, own(START, START_COARSE)),
    // How long a compressed recording is, is known once it is decoded.
    to:
      (sample.isCompressed ? Infinity : sample.to - sample.from) +
      Math.min(0, own(END, END_COARSE)),
    ...(goesRound && round.from >= 0 && round.to > round.from && { round }),
    cents: tuning + (MIDDLE_C - root) * centsAKey,
    centsAKey,
    attenuation: set(ATTENUATION) / 10,
    envelope: {
      delay: secondsOf(set(DELAY, SHORTEST)),
      attack: secondsOf(set(ATTACK, SHORTEST)),
      hold: secondsOf(set(HOLD, SHORTEST)),
      decay: secondsOf(set(DECAY, SHORTEST)),
      sustain: set(SUSTAIN) / 10,
      release: secondsOf(set(RELEASE, SHORTEST)),
    },
    holdAKey: set(HOLD_A_KEY) / 1200,
    decayAKey: set(DECAY_A_KEY) / 1200,
  }
}

// Brings together the layers that differ in nothing but their recording.
// Sounded together they are those recordings added up, so adding them up
// beforehand halves what a sound recorded in stereo takes to keep and to play.
function joined(layers: Layer[]): Layer[] {
  const alike = Map.groupBy(layers, ({ samples: [sample], ...rest }) =>
    JSON.stringify([rest, sample?.rate, sample?.isCompressed]),
  )
  return [...alike.values()].flatMap(([first, ...others]) =>
    first
      ? {
          ...first,
          samples: [first, ...others].flatMap(({ samples }) => samples),
        }
      : [],
  )
}

// Whether some note is in both of two zones.
function meet(one: Generators, other: Generators): boolean {
  return [KEYS, VELOCITIES].every((what) => {
    const { from, to } = overlap(rangeOf(one, what), rangeOf(other, what))
    return from <= to
  })
}

// How many zones there are to bring together for a preset. Its zones can share
// an instrument, so a small file can come to thousands of millions.
function zonesOf({ instruments }: Records, { zones }: PresetRecord): number {
  return zones.reduce((sum, zone) => {
    const instrument = instruments[zone.get(INSTRUMENT) ?? -1]
    return sum + 1 + (instrument?.length ?? 0)
  }, 0)
}

// Every layer of a preset that some note can reach.
export function layersOf(records: Records, preset: PresetRecord): Layer[] {
  if (zonesOf(records, preset) > MOST_ZONES) {
    throw new SoundfontError(TOO_MANY_PARTS)
  }
  return joined(
    playing(preset.zones, INSTRUMENT).flatMap((zone) => {
      const instrument = records.instruments[zone.get(INSTRUMENT) ?? 0]
      if (!instrument) throw new SoundfontError(DAMAGED)
      return playing(instrument, SAMPLE)
        .filter((sampleZone) => meet(zone, sampleZone))
        .map((sampleZone) => layerOf(records, zone, sampleZone))
    }),
  )
}
