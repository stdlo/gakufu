// A note in the Web Audio graph once it has been started: how it is let go,
// or dropped, and how its pitch moves, whatever makes its sound.

import { bentAt, type Bent } from './schedule.ts'

// A note given to the audio graph.
export type Voice = {
  // Gives the note a new written end, in place of the one it had. A wind
  // note is let go a breath before it. It has no effect on a note that
  // has already been let go.
  releaseAt: (time: number) => void
  // Gives the note's pitch new moves, in place of those it had.
  bend: (bends: Bent[]) => void
  // Drops a note that hasn't started.
  cancel: () => void
}

// A note that has been started, and is still to be let go.
export type Tone = {
  sources: (OscillatorNode | AudioBufferSourceNode)[]
  output: AudioNode
}

// How a note's sound ends once it is let go.
export type Release = {
  seconds: number
  // How long before its written end a note is let go, at most: the
  // breath a wind player takes between notes. A string rings on.
  breathSeconds: number
  // Whether it falls by as many decibels in every moment, as a soundfont has
  // it, and not in a straight line.
  isByDecibels?: boolean
}

// A short note gives up no more of its length than this to the breath.
const MOST_BREATH = 0.2

// How far ahead of the audio clock a change is scheduled, so that it is
// still in the future when the audio thread reads it.
const SOONEST = 0.01

// A sound that falls by decibels has fallen by 100 of them in the time it is
// given. It is too soft to be heard when it has fallen by 60, and is ended
// there.
const TIME_CONSTANTS = Math.log(10 ** (100 / 20))
const HEARD_SHARE = 0.6

export function gainNode(context: BaseAudioContext, value: number): GainNode {
  return new GainNode(context, { gain: value })
}

// What sets a source's pitch, with the value of the pitch it starts at. Every
// browser has these, where not every one has a recording's `detune`.
function pitchOf(source: Tone['sources'][number]): {
  param: AudioParam
  start: number
} {
  const param =
    source instanceof OscillatorNode ? source.frequency : source.playbackRate
  return { param, start: param.value }
}

// Has a pitch follow its moves from a time on.
function follow(
  { param, start }: { param: AudioParam; start: number },
  bends: Bent[],
  time: number,
): void {
  const at = (by: number) => start * 2 ** (by / 12)
  param.cancelScheduledValues(0)
  let by = bentAt(bends, time)
  param.setValueAtTime(at(by), time)
  for (const bend of bends) {
    if (bend.to <= time) continue
    const from = Math.max(bend.from, time)
    param.setValueAtTime(at(by), from)
    by = bend.by
    if (bend.to > from) param.exponentialRampToValueAtTime(at(by), bend.to)
    else param.setValueAtTime(at(by), from)
  }
}

// Sends a note that was started on its way, to ring until its end.
export function ringing(
  context: BaseAudioContext,
  destination: AudioNode,
  { sources, output }: Tone,
  note: {
    start: number
    end: number
    // How loud it is beside music with no dynamic, which is 1.
    level: number
    // How a slur joins the note to its neighbours, when one does.
    slur?: { fromBefore: boolean; toNext: boolean }
    // How its pitch moves while it sounds, when it does.
    bends?: Bent[]
  },
  { seconds, breathSeconds, isByDecibels = false }: Release,
): Voice {
  const { level } = note
  // The release has a gain of its own, so it fades from wherever the
  // attack or the decay has got to. It holds the note's loudness too.
  const release = gainNode(context, level)
  output.connect(release).connect(destination)

  let end = Infinity
  const releaseAt = (time: number) => {
    if (end <= context.currentTime) return
    // No breath is taken inside a slur, nor out of a note that has not
    // begun. A short note gives up only part of itself, and fades in what
    // it gave up, so there is still a gap before the next.
    const sounded = Math.max(0, time - note.start)
    const pause = note.slur?.toNext
      ? 0
      : Math.min(breathSeconds, sounded * MOST_BREATH)
    const fade = pause > 0 ? Math.min(seconds, pause * 0.8) : seconds
    // An end that has already passed is moved to now, which would cut the
    // fade short: the note is let go no earlier than a moment from now.
    end = Math.max(time - pause, Math.min(time, context.currentTime + SOONEST))
    release.gain.cancelScheduledValues(0)
    release.gain.setValueAtTime(level, end)
    if (isByDecibels) {
      release.gain.setTargetAtTime(0, end, fade / TIME_CONSTANTS)
    } else {
      release.gain.linearRampToValueAtTime(0, end + fade)
    }
    const heard = isByDecibels ? fade * HEARD_SHARE : fade
    for (const source of sources) source.stop(end + heard)
  }
  releaseAt(note.end)

  const pitches = sources.map(pitchOf)
  const bend = (bends: Bent[]) => {
    const time = Math.max(note.start, context.currentTime + SOONEST)
    for (const pitch of pitches) follow(pitch, bends, time)
  }
  if (note.bends) {
    for (const pitch of pitches) follow(pitch, note.bends, note.start)
  }

  return {
    releaseAt,
    bend,
    cancel: () => {
      for (const source of sources) source.stop()
      release.disconnect()
    },
  }
}
