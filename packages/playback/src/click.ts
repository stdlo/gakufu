// The click a take is played to: a short tick on each beat, brighter on
// a measure's first, given to the audio clock ahead of time. A tick is a
// burst of noise and not a tone, so a microphone that hears it from the
// speakers during a take has no pitch to take for a note.

import type { ClickBeat } from '@gakufu/core'
import type { Output } from './output.ts'

// Clicks go to the audio clock this many seconds ahead, as a player's
// notes do, and for the same reason.
const LOOK_AHEAD = 1.5
const TICK_MILLISECONDS = 100
// Time to get the first click into the audio graph before it is due.
const START_DELAY = 0.1
const FADE_SECONDS = 0.02

const CLICK_PEAK = 0.5
// A click dies away to about a third in this long.
const CLICK_DECAY_SECONDS = 0.004
const CLICK_SECONDS = 0.03
// A click off the first beat is played at half speed, which makes it
// lower and duller than the one on it.
const BEAT_RATE = 0.5

type Run = {
  output: Output
  mix: GainNode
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
  // `beats` gives the clicks from one time up to, but not at, another.
  // Returns the time on the audio clock of the downbeat. Aborting the
  // signal stops the clicks.
  start(
    output: Output,
    beats: (from: number, to: number) => ClickBeat[],
    from: number,
    signal: AbortSignal,
  ): number {
    this.stop()
    signal.throwIfAborted()
    signal.addEventListener('abort', () => this.stop(), { once: true })
    const mix = new GainNode(output.context)
    mix.connect(output.master)
    const downbeat = output.context.currentTime + START_DELAY - from
    const tick = tickOf(output.context)
    const schedule = () => {
      const to = output.context.currentTime - downbeat + LOOK_AHEAD
      for (const { time, isDownbeat } of beats(run.scheduledTo, to)) {
        startTick(mix, tick, isDownbeat, downbeat + time)
      }
      run.scheduledTo = to
    }
    const run: Run = {
      output,
      mix,
      downbeat,
      scheduledTo: from,
      timer: setInterval(schedule, TICK_MILLISECONDS),
    }
    this.#run = run
    schedule()
    return downbeat
  }

  // How far the take is from its first downbeat now, in seconds: below
  // zero while it is counted in.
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

// The sound of one click: noise that dies away.
export function tickOf(context: BaseAudioContext): AudioBuffer {
  const length = Math.round(context.sampleRate * CLICK_SECONDS)
  const tick = new AudioBuffer({ length, sampleRate: context.sampleRate })
  const samples = tick.getChannelData(0)
  const decay = context.sampleRate * CLICK_DECAY_SECONDS
  for (let index = 0; index < length; index += 1) {
    const noise = Math.random() * 2 - 1
    samples[index] = CLICK_PEAK * noise * Math.exp(-index / decay)
  }
  return tick
}
