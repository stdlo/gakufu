// A stand-in for the browser's audio, whose clock a test moves, so that an
// hour of playing takes a moment. It makes no sound: it keeps when each
// piano note and each click starts and stops on that clock.

import { mock } from 'node:test'

// A source of sound on the clock. One that was stopped before it started was
// never heard.
type Source = { start: number; stop: number }

export type HeardNote = Source & { midi: number }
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

// A piano note is two oscillators, and the triangle is the one at its pitch.
class StandInOscillator extends StandInSource {
  constructor(context: unknown, options: OscillatorOptions) {
    super(context)
    if (options.type !== 'triangle') return
    const { frequency = 440 } = options
    const midi = Math.round(69 + 12 * Math.log2(frequency / 440))
    notes.push(Object.assign(this.source, { midi }))
  }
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
