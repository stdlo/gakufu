import {
  DEFAULT_VELOCITY,
  type ClickBeat,
  type Performance,
  type PerformedNote,
} from '@gakufu/core'
import { startTick, tickOf } from './click.ts'
import {
  audioOutput,
  notReady,
  soundName,
  turnOn,
  whenStill,
  type Output,
} from './output.ts'
import {
  bentBy,
  firstSound,
  notesStarting,
  notesUnderWay,
  positionAt,
  roundAt,
  roundEnd,
  soundingEnd,
  timeAt,
  type Anchor,
  type Round,
} from './schedule.ts'
import { layersFor, startLayers } from './layers.ts'
import { isImported, isSampled, OWN_SOUND } from './sounds.ts'
import type { Voice } from './voice.ts'
import { breathOf, startVoice } from './voices.ts'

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

// A note or a click given to the audio clock, with the positions it starts at
// and is let go at.
type Given = { start: number; end: number; voice: Voice; note?: PerformedNote }

// One run of playback, from play to pause, stop, or the end.
type Run = {
  output: Output
  // What this run's notes go through, so they can be faded out together.
  mix: GainNode
  anchor: Anchor
  // The round that sounds and those after it with notes on the clock. What
  // plays once is one round.
  rounds: Round[]
  clicks: ClickBeat[]
  // Everything that starts before this position has been scheduled.
  scheduledTo: number
  given: Given[]
  timer: ReturnType<typeof setInterval>
  // Aborted when the run ends.
  over: AbortController
}

// Plays a performance once, or a passage's round and round. Positions are
// seconds into the performance as it was loaded, whatever the tempo scale, so
// they compare directly with the times of its notes and measures. What sound is
// not ready when it starts, or when a round of a passage is laid, is heard in
// the app's own to the end of that.
export class Player {
  // What is loaded, or in a passage that was paused, the round it was in.
  #performance = NOTHING
  // What each round after the one that sounds plays, while a passage is
  // loaded.
  #nextRound: Performance | undefined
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
    this.#nextRound = undefined
  }

  // Loads a passage, which plays round and round until it is paused or
  // stopped. Each round starts at the moment the one before it ends.
  loadPassage(performance: Performance): void {
    this.load(performance)
    this.changePassage(performance)
  }

  // Changes the passage from its next round on: the one that sounds is played
  // to its end as it was.
  changePassage(performance: Performance): void {
    if (!(performance.length > 0)) {
      throw new RangeError('A passage that repeats lasts longer than nothing')
    }
    this.#nextRound = performance
    const run = this.#run
    if (!run) return
    const position = positionNow(run)
    const sounding = roundAt(run.rounds, position)
    if (!sounding) this.#performance = performance
    run.rounds = [sounding ?? roundOf(performance, 0)]
    takeBack(run, position)
    this.#tick(run)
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
    return this.heard.position
  }

  // What sounds now, which in a passage is one round of it, and the position
  // in that. While it is counted in, that is its start.
  get heard(): { performance: Performance; position: number } {
    const run = this.#run
    if (!run) {
      const position = this.#restingPosition
      return { performance: this.#performance, position }
    }
    const position = positionNow(run)
    const round = roundAt(run.rounds, position)
    if (!round) return { performance: this.#performance, position: 0 }
    const { performance, start } = round
    return {
      performance,
      position: Math.min(position - start, performance.length),
    }
  }

  // Plays from a position, or from where it was paused, with clicks at the
  // times that are given, in seconds from the start. Those below zero come
  // before it, to count it in. The first call has to come from a click or a
  // key press, or the browser keeps the sound off. Settles once the sound is
  // on, and rejects when it can't be: nothing is playing then, and the next
  // call goes on from the same position.
  async play(from = this.position, clicks: ClickBeat[] = []): Promise<void> {
    this.#silence()
    const run = this.#start(audioOutput(), from, clicks)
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
    const { over } =
      output === run.output ? run : this.#start(output, from, clicks)
    whenStill(
      output,
      () => {
        this.pause()
        this.#onStill()
      },
      over.signal,
    )
  }

  #start(output: Output, from: number, clicks: ClickBeat[]): Run {
    const { context, master } = output
    const opening = from > 0 ? from : firstSound(this.#performance)
    const position = Math.min(opening, clicks[0]?.time ?? opening)
    const mix = new GainNode(context)
    mix.connect(master)
    const run: Run = {
      output,
      mix,
      anchor: {
        position,
        time: context.currentTime + START_DELAY,
        tempoScale: this.#tempoScale,
      },
      rounds: [roundOf(this.#performance, 0)],
      clicks,
      scheduledTo: position,
      given: [],
      timer: setInterval(() => this.#tick(run), TICK_MILLISECONDS),
      over: new AbortController(),
    }
    this.#setRun(run)
    for (const round of run.rounds) {
      for (const note of notesUnderWay(round.performance, opening)) {
        sound(run, note, round)
      }
    }
    this.#tick(run)
    return run
  }

  pause(): void {
    const { performance, position } = this.heard
    this.#performance = performance
    this.#restingPosition = position
    this.#silence()
  }

  stop(): void {
    this.#silence()
    this.#performance = this.#nextRound ?? this.#performance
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
    const position = positionNow(run)
    const time = Math.max(run.output.context.currentTime, run.anchor.time)
    run.anchor = { position, time, tempoScale }
    takeBack(run, position)
    for (const { start, end, voice, note } of run.given) {
      voice.releaseAt(timeAt(run.anchor, end))
      if (note?.moves) {
        voice.bend(bentBy(note, run.anchor, start - note.start))
      }
    }
    this.#tick(run)
  }

  #tick(run: Run): void {
    const now = run.output.context.currentTime
    const position = positionAt(run.anchor, now)
    if (!this.#nextRound && position >= this.#performance.length) {
      // The last notes are left to ring.
      this.#restingPosition = 0
      this.#end(run)
      return
    }
    run.given = run.given.filter(({ end }) => end > position)
    const to = positionAt(run.anchor, now + LOOK_AHEAD)
    this.#layRounds(run, position, to)
    for (const round of run.rounds) {
      const { performance, start } = round
      const from = run.scheduledTo - start
      for (const note of notesStarting(performance, from, to - start)) {
        sound(run, note, round)
      }
    }
    for (const beat of run.clicks) {
      if (beat.time >= run.scheduledTo && beat.time < to) click(run, beat)
    }
    run.scheduledTo = to
  }

  // Lets go of the rounds that are over, and lays the next ones of a passage
  // end to end up to a position. The small notes that lead to a round sound in
  // the end of the one before it, so it is laid in time for those.
  #layRounds(run: Run, position: number, to: number): void {
    const performance = this.#nextRound
    if (!performance) return
    let last = run.rounds.at(-1)
    while (last && roundEnd(last) + firstSound(performance) < to) {
      last = roundOf(performance, roundEnd(last))
      run.rounds.push(last)
    }
    run.rounds = run.rounds.filter((round) => roundEnd(round) > position)
  }

  // A passage ends as its notes do, each let go as it would be at its end.
  // Anything else is faded out at once.
  #silence(): void {
    const run = this.#run
    if (!run) return
    const now = run.output.context.currentTime
    if (this.#nextRound) {
      const position = positionNow(run)
      for (const { start, voice } of run.given) {
        if (start < position) voice.releaseAt(now + FADE_SECONDS)
        else voice.cancel()
      }
    } else {
      const fadeStart = now + FADE_SECONDS
      const fadeEnd = fadeStart + FADE_SECONDS
      run.mix.gain.setValueAtTime(1, fadeStart)
      run.mix.gain.linearRampToValueAtTime(0, fadeEnd)
      for (const { voice } of run.given) voice.releaseAt(fadeEnd)
    }
    this.#end(run)
  }

  #end({ timer, over }: Run): void {
    clearInterval(timer)
    over.abort()
    this.#setRun(undefined)
  }
}

function roundOf(performance: Performance, start: number): Round {
  return { performance, start, inOwn: notReady(performance.notes) }
}

// How loud a note is beside one struck as hard as music with no dynamic
// is: the square of how hard it is struck, which is how MIDI instruments
// commonly answer a key's velocity.
function levelOf(note: PerformedNote): number {
  return ((note.velocity ?? DEFAULT_VELOCITY) / DEFAULT_VELOCITY) ** 2
}

function positionNow({ anchor, output }: Run): number {
  return positionAt(anchor, output.context.currentTime)
}

// Takes back what was given to the audio clock and has not started by a
// position, to be given again from there.
function takeBack(run: Run, position: number): void {
  for (const { start, voice } of run.given) {
    if (start >= position) voice.cancel()
  }
  run.given = run.given.filter(({ start }) => start < position)
  run.scheduledTo = position
}

// Gives a note of a round to the audio clock, to sound until its key is let go
// or the pedal that holds it lifts. One that should have started already starts
// now, for what is left of it.
function sound(run: Run, note: PerformedNote, round: Round): void {
  const { context } = run.output
  const { start: roundStart } = round
  const position = roundStart + note.start
  const letGoAt = roundStart + soundingEnd(note)
  const earliest = Math.max(context.currentTime, run.anchor.time)
  const start = Math.max(timeAt(run.anchor, position), earliest)
  const end = timeAt(run.anchor, letGoAt)
  if (end <= start) return
  const voice = started(run, note, round, start, end)
  run.given.push({ start: position, end: letGoAt, voice, note })
}

// Starts a note in the sound of its part, or in the app's own where that one
// was not ready as the round was laid.
function started(
  { output, mix, anchor }: Run,
  note: PerformedNote,
  { start: roundStart, inOwn }: Round,
  start: number,
  end: number,
): Voice {
  const { instrument, sound: chosen = instrument, midi, slur, moves } = note
  const played = {
    midi,
    start,
    end,
    level: levelOf(note),
    ...(slur ? { slur } : {}),
    ...(moves ? { bends: bentBy(note, anchor, roundStart) } : {}),
  }
  const isInOwn = inOwn.has(soundName(chosen))
  if (!isImported(chosen)) {
    const heard = isInOwn && isSampled(chosen) ? OWN_SOUND[chosen] : chosen
    return startVoice(output.context, mix, { ...played, sound: heard })
  }
  const layers = isInOwn ? undefined : layersFor(chosen, note)
  if (layers) {
    return startLayers(output.context, mix, layers, {
      ...played,
      breathSeconds: breathOf(instrument),
    })
  }
  return startVoice(output.context, mix, { ...played, sound: instrument })
}

// Gives a click to the audio clock. It is over as soon as it has sounded, so
// there is nothing to let go.
function click(run: Run, { time, isDownbeat }: ClickBeat): void {
  const tick = tickOf(run.output.context)
  const at = timeAt(run.anchor, time)
  const source = startTick(run.mix, tick, isDownbeat, at)
  const voice: Voice = {
    releaseAt: () => undefined,
    bend: () => undefined,
    cancel: () => source.stop(),
  }
  run.given.push({ start: time, end: time, voice })
}
