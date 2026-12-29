import {
  DEFAULT_VELOCITY,
  type Performance,
  type PerformedNote,
} from '@gakufu/core'
import { audioOutput, turnOn, whenStill, type Output } from './output.ts'
import {
  notesStarting,
  notesUnderWay,
  positionAt,
  soundingEnd,
  timeAt,
  type Anchor,
} from './schedule.ts'
import { startVoice, type Voice } from './voices.ts'

// Notes go to the audio clock this many seconds ahead, so a busy main
// thread doesn't hold them up. A background tab's timers fire only once a
// second, and this outlasts that.
const LOOK_AHEAD = 1.5
const TICK_MILLISECONDS = 100
// Time to get the first notes into the audio graph before they are due.
const START_DELAY = 0.05
// A fade this short is heard as a stop, but without a click. It starts as
// long after the call, because the clock moves on before the audio thread
// learns of it.
const FADE_SECONDS = 0.02

const NOTHING: Performance = { notes: [], measures: [], pedals: [], length: 0 }

// One run of playback, from play to pause, stop, or the end.
type Run = {
  output: Output
  // What this run's notes go through, so they can be faded out together.
  mix: GainNode
  anchor: Anchor
  // Every note that starts before this position has been scheduled.
  scheduledTo: number
  voices: { note: PerformedNote; voice: Voice }[]
  timer: ReturnType<typeof setInterval>
  // Aborted when the run ends.
  over: AbortController
}

// Plays a performance. Positions are seconds into the performance as it
// was loaded, whatever the tempo scale, so they compare directly with the
// times of its notes and measures.
export class Player {
  #performance = NOTHING
  #tempoScale = 1
  #run: Run | undefined
  // Where playback goes on from when nothing is playing.
  #restingPosition = 0
  #listeners = new Set<() => void>()
  readonly #onStill: () => void

  // `onStill` is called when the sound dies while something plays. It is
  // paused then, and the next play goes on from there on another output.
  constructor(onStill: () => void = () => undefined) {
    this.#onStill = onStill
  }

  // Stops, and goes back to the start.
  load(performance: Performance): void {
    this.stop()
    this.#performance = performance
  }

  get isPlaying(): boolean {
    return this.#run !== undefined
  }

  // Calls `listener` each time playing starts, and each time it stops: at a
  // pause, a stop, or the end. Returns what ends the calls.
  onPlayingChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #setRun(run: Run | undefined): void {
    const wasPlaying = this.isPlaying
    this.#run = run
    if (this.isPlaying === wasPlaying) return
    for (const listener of this.#listeners) listener()
  }

  get position(): number {
    if (!this.#run) return this.#restingPosition
    const { anchor, output } = this.#run
    return Math.min(
      positionAt(anchor, output.context.currentTime),
      this.#performance.length,
    )
  }

  // Plays from a position, or from where it was paused. The first call has
  // to come from a click or a key press, or the browser keeps the sound
  // off. Settles once the sound is on, and rejects when it can't be: nothing
  // is playing then, and the next call goes on from the same position.
  async play(from = this.position): Promise<void> {
    this.#silence()
    const run = this.#start(audioOutput(), from)
    let output: Output
    try {
      output = await turnOn(run.output)
    } catch (error) {
      // Paused, or played from elsewhere, while the browser took its time.
      if (this.#run !== run) return
      this.#silence()
      this.#restingPosition = from
      throw error
    }
    if (this.#run !== run) return
    // Turning the sound on may have taken another output, which has none of
    // the notes given to the first.
    if (output !== run.output) this.#silence()
    const { over } = output === run.output ? run : this.#start(output, from)
    whenStill(
      output,
      () => {
        this.pause()
        this.#onStill()
      },
      over.signal,
    )
  }

  #start(output: Output, from: number): Run {
    const { context, master } = output
    const mix = new GainNode(context)
    mix.connect(master)
    const run: Run = {
      output,
      mix,
      anchor: {
        position: from,
        time: context.currentTime + START_DELAY,
        tempoScale: this.#tempoScale,
      },
      scheduledTo: from,
      voices: [],
      timer: setInterval(() => this.#tick(run), TICK_MILLISECONDS),
      over: new AbortController(),
    }
    this.#setRun(run)
    for (const note of notesUnderWay(this.#performance, from)) sound(run, note)
    this.#tick(run)
    return run
  }

  pause(): void {
    this.#restingPosition = this.position
    this.#silence()
  }

  stop(): void {
    this.#silence()
    this.#restingPosition = 0
  }

  // 0.5 is half speed. A note that is sounding goes on, and ends when the
  // new speed says.
  setTempoScale(tempoScale: number): void {
    if (!(tempoScale > 0)) {
      throw new RangeError(`A tempo scale is above 0, not ${tempoScale}`)
    }
    this.#tempoScale = tempoScale
    const run = this.#run
    if (!run) return
    const position = this.position
    const time = Math.max(run.output.context.currentTime, run.anchor.time)
    run.anchor = { position, time, tempoScale }
    const started = run.voices.filter(({ note }) => note.start < position)
    const waiting = run.voices.filter(({ note }) => note.start >= position)
    for (const { voice } of waiting) voice.cancel()
    for (const { note, voice } of started) {
      voice.releaseAt(timeAt(run.anchor, soundingEnd(note)))
    }
    run.voices = started
    run.scheduledTo = position
    this.#tick(run)
  }

  #tick(run: Run): void {
    const now = run.output.context.currentTime
    const position = positionAt(run.anchor, now)
    if (position >= this.#performance.length) {
      // The last notes are left to ring.
      this.#restingPosition = 0
      this.#end(run)
      return
    }
    run.voices = run.voices.filter(({ note }) => soundingEnd(note) > position)
    const to = positionAt(run.anchor, now + LOOK_AHEAD)
    for (const note of notesStarting(this.#performance, run.scheduledTo, to)) {
      sound(run, note)
    }
    run.scheduledTo = to
  }

  #silence(): void {
    if (!this.#run) return
    const { mix, voices, output } = this.#run
    const fadeStart = output.context.currentTime + FADE_SECONDS
    const fadeEnd = fadeStart + FADE_SECONDS
    mix.gain.setValueAtTime(1, fadeStart)
    mix.gain.linearRampToValueAtTime(0, fadeEnd)
    for (const { voice } of voices) voice.releaseAt(fadeEnd)
    this.#end(this.#run)
  }

  #end({ timer, over }: Run): void {
    clearInterval(timer)
    over.abort()
    this.#setRun(undefined)
  }
}

// How loud a note is beside one struck as hard as music with no dynamic
// is: the square of how hard it is struck, which is how MIDI instruments
// commonly answer a key's velocity.
function levelOf(note: PerformedNote): number {
  return ((note.velocity ?? DEFAULT_VELOCITY) / DEFAULT_VELOCITY) ** 2
}

// Gives a note to the audio clock, to sound until its key is let go or
// the pedal that holds it lifts. One that should have started already
// starts now, for what is left of it.
function sound(run: Run, note: PerformedNote): void {
  const { context } = run.output
  const earliest = Math.max(context.currentTime, run.anchor.time)
  const start = Math.max(timeAt(run.anchor, note.start), earliest)
  const end = timeAt(run.anchor, soundingEnd(note))
  if (end <= start) return
  const { instrument, midi, slur } = note
  const voice = startVoice(context, run.mix, {
    sound: note.sound ?? instrument,
    midi,
    start,
    end,
    level: levelOf(note),
    ...(slur ? { slur } : {}),
  })
  run.voices.push({ note, voice })
}
