// A stand-in for the browser's audio, whose clock a test moves, so that an
// hour of playing takes a moment. It makes no sound: it keeps when each
// piano or guitar note and each click starts and stops on that clock.

import { mock } from 'node:test'

// A source of sound on the clock. One that was stopped before it started was
// never heard.
type Source = { start: number; stop: number }

// A pitch that a note has at a time, or comes to then in a straight line from
// the one it had.
type Pitch = { midi: number; time: number; isSlidTo?: true }

export type HeardNote = Source & { midi: number; pitches: Pitch[] }
export type HeardClick = Source & { isDownbeat: boolean }

let now = 0
const notes: HeardNote[] = []
const clicks: HeardClick[] = []

class StandInContext {
  readonly sampleRate = 48_000
  readonly destination = {}
  readonly state = 'running'
  get currentTime(): number {
    return now
  }
  addEventListener(): void {}
  resume(): Promise<void> {
    return Promise.resolve()
  }
}

// What every node of the graph does here, which is nothing.
class StandInNode {
  readonly context: unknown
  readonly gain = {
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  }
  constructor(context: unknown) {
    this.context = context
  }
  connect<Node>(to: Node): Node {
    return to
  }
  disconnect(): void {}
}

class StandInSource extends StandInNode {
  protected readonly source: Source = { start: Infinity, stop: Infinity }
  start(when: number): void {
    this.source.start = when
  }
  stop(when = now): void {
    this.source.stop = when
  }
}

function midiOf(frequency: number): number {
  return Number((69 + 12 * Math.log2(frequency / 440)).toFixed(6))
}

// The frequency of a sound, which keeps the pitches it is given.
class StandInFrequency {
  readonly value: number
  readonly pitches: Pitch[] = []
  constructor(value: number) {
    this.value = value
  }
  setValueAtTime(value: number, time: number): void {
    this.pitches.push({ midi: midiOf(value), time })
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.pitches.push({ midi: midiOf(value), time, isSlidTo: true })
  }
  setTargetAtTime(): void {}
  cancelScheduledValues(time: number): void {
    const kept = this.pitches.filter((pitch) => pitch.time < time)
    this.pitches.splice(0, Infinity, ...kept)
  }
}

// A piano note is two oscillators, and the triangle is the one at its pitch. A
// guitar note is one, a sawtooth.
class StandInOscillator extends StandInSource {
  readonly frequency: StandInFrequency
  constructor(context: unknown, options: OscillatorOptions) {
    super(context)
    const { type, frequency = 440 } = options
    this.frequency = new StandInFrequency(frequency)
    if (type !== 'triangle' && type !== 'sawtooth') return
    const { pitches } = this.frequency
    notes.push(Object.assign(this.source, { midi: midiOf(frequency), pitches }))
  }
}

class StandInFilter extends StandInNode {
  readonly frequency = new StandInFrequency(0)
}

class StandInBuffer {
  readonly #samples: Float32Array
  constructor({ length }: AudioBufferOptions) {
    this.#samples = new Float32Array(length)
  }
  getChannelData(): Float32Array {
    return this.#samples
  }
}

class StandInBufferSource extends StandInSource {
  constructor(context: unknown, options: AudioBufferSourceOptions) {
    super(context)
    const isDownbeat = options.playbackRate === 1
    clicks.push(Object.assign(this.source, { isDownbeat }))
  }
}

// Puts the stand-in where the browser's audio would be, and the timers that
// feed the clock under the test's hand, for the tests of a file.
export function standInForAudio(): void {
  Object.assign(globalThis, {
    AudioContext: StandInContext,
    GainNode: StandInNode,
    DynamicsCompressorNode: StandInNode,
    OscillatorNode: StandInOscillator,
    BiquadFilterNode: StandInFilter,
    AudioBuffer: StandInBuffer,
    AudioBufferSourceNode: StandInBufferSource,
    document: new EventTarget(),
  })
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
}

const STEP_SECONDS = 0.02

// Moves the clock on, with the timers that fire on the way and what follows
// from each.
export async function clockGoesOn(seconds: number): Promise<void> {
  const until = now + seconds
  while (now < until) {
    now = Math.min(until, now + STEP_SECONDS)
    mock.timers.tick(STEP_SECONDS * 1000)
    // A promise that settled lets go of what awaits it.
    await Promise.resolve()
  }
}

// Moves the clock on while the page can do nothing, as one that is busy or in
// the background, and then lets its timers fire once.
export async function pageIsHeldUpFor(seconds: number): Promise<void> {
  now += seconds
  mock.timers.tick(100)
  await Promise.resolve()
}

export function clockTime(): number {
  return now
}

function heard<Kind extends Source>(sources: Kind[], from: number): Kind[] {
  return sources
    .filter(({ start, stop }) => start >= from && start < now && stop > start)
    .toSorted((a, b) => a.start - b.start)
}

// The notes that have started from a time on, in the order they did.
export function notesFrom(time: number): HeardNote[] {
  return heard(notes, time)
}

export function clicksFrom(time: number): HeardClick[] {
  return heard(clicks, time)
}
