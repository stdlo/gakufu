// The click a take is played to: a short tick on each beat, higher on a
// measure's first, given to the audio clock ahead of time.

import { audioOutput, type Output } from './output.ts'

// A click, in seconds from the downbeat of the take's first measure. The
// measures counted in come before it, at times below zero.
export type ClickBeat = { time: number; isDownbeat: boolean }

// Clicks go to the audio clock this many seconds ahead, as a player's
// notes do, and for the same reason.
const LOOK_AHEAD = 1.5
const TICK_MILLISECONDS = 100
// Time to get the first click into the audio graph before it is due.
const START_DELAY = 0.1
const FADE_SECONDS = 0.02

const BEAT_HERTZ = 1000
const DOWNBEAT_HERTZ = 1500
const CLICK_PEAK = 0.5
// A click dies away to about a third in this long.
const CLICK_DECAY_SECONDS = 0.012
const CLICK_SECONDS = 0.08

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
  // zero by the length of what is counted in. `beats` gives the clicks
  // from one time up to, but not at, another. It has to be called from a
  // click or a key press, or the browser keeps the sound off. Settles
  // with the time on the audio clock of the downbeat.
  async start(
    beats: (from: number, to: number) => ClickBeat[],
    from: number,
  ): Promise<number> {
    this.stop()
    const output = audioOutput()
    await output.context.resume()
    const mix = new GainNode(output.context)
    mix.connect(output.master)
    const downbeat = output.context.currentTime + START_DELAY - from
    const schedule = () => {
      const to = output.context.currentTime - downbeat + LOOK_AHEAD
      for (const beat of beats(run.scheduledTo, to)) {
        sound(output.context, mix, downbeat + beat.time, beat.isDownbeat)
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

function sound(
  context: AudioContext,
  mix: AudioNode,
  time: number,
  isDownbeat: boolean,
): void {
  const start = Math.max(time, context.currentTime)
  const tone = new OscillatorNode(context, {
    frequency: isDownbeat ? DOWNBEAT_HERTZ : BEAT_HERTZ,
  })
  const envelope = new GainNode(context, { gain: 0 })
  envelope.gain.setValueAtTime(CLICK_PEAK, start)
  envelope.gain.setTargetAtTime(0, start, CLICK_DECAY_SECONDS)
  tone.connect(envelope).connect(mix)
  tone.start(start)
  tone.stop(start + CLICK_SECONDS)
}
