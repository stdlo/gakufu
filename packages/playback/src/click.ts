// The click a take is played to, and a metronome's: a short tick on each
// beat, brighter on a measure's first, given to the audio clock ahead of time.
// The tick of a take is a burst of noise and not a tone, so a microphone that
// hears it from the speakers has no pitch to take for a note.

import type { ClickBeat } from '@gakufu/core'
import type { Output } from './output.ts'

// Clicks go to the audio clock this many seconds ahead, as a player's
// notes do, and for the same reason.
const LOOK_AHEAD = 1.5
const TICK_MILLISECONDS = 100
// Time to get the first click into the audio graph before it is due.
const START_DELAY = 0.1
// One that is due longer ago than this is left out: after a page was held up,
// all it missed would else sound at once.
const LATE_SECONDS = 0.1
const FADE_SECONDS = 0.02

const CLICK_PEAK = 0.5
// A click dies away to about a third in this long.
const CLICK_DECAY_SECONDS = 0.004
const CLICK_SECONDS = 0.03
// A click off the first beat is played at half speed, which makes it
// lower and duller than the one on it.
const BEAT_RATE = 0.5
// One between two beats is softer than theirs.
const BETWEEN_GAIN = 0.35

export type ClickSound = 'click' | 'wood' | 'beep'

export type Tick = ClickBeat & { isBetween?: boolean }

// Gives the clicks from one time up to, but not at, another, in seconds from
// the first downbeat.
export type Ticks = (from: number, to: number) => Tick[]

type Run = {
  output: Output
  mix: GainNode
  // Where the clicks between two beats go.
  soft: GainNode
  ticks: Ticks
  tick: AudioBuffer
  // The clicks given to the audio clock that may not have sounded yet, by the
  // seconds from the downbeat, as `ticks` has them.
  given: { source: AudioScheduledSourceNode; time: number }[]
  // The time on the audio clock of the take's first downbeat.
  downbeat: number
  // Every click before this many seconds from the downbeat is scheduled.
  scheduledTo: number
  timer: ReturnType<typeof setInterval>
}

export class Click {
  #run: Run | undefined

  // Starts clicking at `from`, seconds from the downbeat, which is below
  // zero by the length of what is counted in, on an output that is on.
  // Returns the time on the audio clock of the downbeat. Aborting the
  // signal stops the clicks.
  start(
    output: Output,
    ticks: Ticks,
    from: number,
    signal: AbortSignal,
    sound: ClickSound = 'click',
  ): number {
    this.stop()
    signal.throwIfAborted()
    signal.addEventListener('abort', () => this.stop(), { once: true })
    const mix = new GainNode(output.context)
    mix.connect(output.master)
    const soft = new GainNode(output.context, { gain: BETWEEN_GAIN })
    soft.connect(mix)
    const downbeat = output.context.currentTime + START_DELAY - from
    const run: Run = {
      output,
      mix,
      soft,
      ticks,
      tick: tickOf(output.context, sound),
      given: [],
      downbeat,
      scheduledTo: from,
      timer: setInterval(() => schedule(run), TICK_MILLISECONDS),
    }
    this.#run = run
    schedule(run)
    return downbeat
  }

  // Goes on with other clicks from now, in place of those that were given to
  // the audio clock and have not sounded yet. `ticksFrom` is given what now is,
  // in seconds from the downbeat, since the clock may go on before it is read
  // again: a click that is due now has not sounded, and those before it have.
  change(ticksFrom: (now: number) => Ticks, sound: ClickSound): void {
    const run = this.#run
    if (!run) return
    const now = run.output.context.currentTime - run.downbeat
    for (const { source, time } of run.given) if (time >= now) source.stop()
    run.given = []
    run.ticks = ticksFrom(now)
    run.tick = tickOf(run.output.context, sound)
    run.scheduledTo = now
    schedule(run)
  }

  // How far the click is from its first downbeat now, in seconds: below
  // zero while a take is counted in.
  get time(): number | undefined {
    if (!this.#run) return undefined
    return this.#run.output.context.currentTime - this.#run.downbeat
  }

  // The clicks already given to the audio clock are faded out with it.
  stop(): void {
    if (!this.#run) return
    const { timer, mix, output } = this.#run
    clearInterval(timer)
    const fadeStart = output.context.currentTime + FADE_SECONDS
    mix.gain.setValueAtTime(1, fadeStart)
    mix.gain.linearRampToValueAtTime(0, fadeStart + FADE_SECONDS)
    this.#run = undefined
  }
}

function schedule(run: Run): void {
  const now = run.output.context.currentTime
  const from = now - run.downbeat
  const to = from + LOOK_AHEAD
  run.given = run.given.filter(({ time }) => time >= from)
  for (const { time, isDownbeat, isBetween } of run.ticks(
    run.scheduledTo,
    to,
  )) {
    if (time < from - LATE_SECONDS) continue
    const mix = isBetween ? run.soft : run.mix
    run.given.push({
      source: startTick(mix, run.tick, isDownbeat, run.downbeat + time),
      time,
    })
  }
  run.scheduledTo = to
}

// Gives one click to the audio clock, or sounds it now if it is late.
export function startTick(
  mix: AudioNode,
  tick: AudioBuffer,
  isDownbeat: boolean,
  time: number,
): AudioScheduledSourceNode {
  const source = new AudioBufferSourceNode(mix.context, {
    buffer: tick,
    playbackRate: isDownbeat ? 1 : BEAT_RATE,
  })
  source.connect(mix)
  source.start(Math.max(time, mix.context.currentTime))
  return source
}

// What each sound is made of, by the seconds since it began, before it dies
// away in `decay` seconds.
const SOUNDS: Record<
  ClickSound,
  { seconds: number; decay: number; wave: (time: number) => number }
> = {
  click: {
    seconds: CLICK_SECONDS,
    decay: CLICK_DECAY_SECONDS,
    wave: () => Math.random() * 2 - 1,
  },
  // A block of wood has two tones that are no octave apart.
  wood: {
    seconds: 0.08,
    decay: 0.012,
    wave: (time) =>
      0.7 * Math.sin(2 * Math.PI * 1600 * time) +
      0.5 * Math.sin(2 * Math.PI * 2570 * time),
  },
  // It swells for a moment, or it would begin with a click of its own.
  beep: {
    seconds: 0.12,
    decay: 0.025,
    wave: (time) =>
      Math.min(1, time / 0.002) * Math.sin(2 * Math.PI * 1760 * time),
  },
}

// The sound of one click, which dies away.
export function tickOf(
  context: BaseAudioContext,
  sound: ClickSound = 'click',
): AudioBuffer {
  const { sampleRate } = context
  const { seconds, decay, wave } = SOUNDS[sound]
  const length = Math.round(sampleRate * seconds)
  const tick = new AudioBuffer({ length, sampleRate })
  const samples = tick.getChannelData(0)
  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate
    samples[index] = CLICK_PEAK * wave(time) * Math.exp(-time / decay)
  }
  return tick
}
