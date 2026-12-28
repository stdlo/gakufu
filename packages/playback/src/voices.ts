// The sound of each instrument, synthesised in the Web Audio graph so
// playback needs no samples and works offline.

import type { Instrument } from '@gakufu/core'

// A note given to the audio graph.
export type Voice = {
  // Gives the note a new written end, in place of the one it had. A wind
  // note is let go a breath before it. It has no effect on a note that
  // has already been let go.
  releaseAt: (time: number) => void
  // Drops a note that hasn't started.
  cancel: () => void
}

type Tone = { sources: AudioScheduledSourceNode[]; output: AudioNode }

type Timbre = {
  // `isTongued` is false for a note a slur joins to the one before it.
  tone: (
    context: BaseAudioContext,
    frequency: number,
    start: number,
    isTongued: boolean,
  ) => Tone
  releaseSeconds: number
  // How long before its written end a note is let go, at most: the
  // breath a wind player takes between notes. A string rings on.
  breathSeconds: number
}

// A short note gives up no more of its length than this to the breath.
const MOST_BREATH = 0.2

function gainNode(context: BaseAudioContext, value: number): GainNode {
  return new GainNode(context, { gain: value })
}

// A gain that rises to a peak and then dies away. `decaySeconds` is how
// long it takes to fall to about a third.
function struck(
  context: BaseAudioContext,
  start: number,
  shape: { peak: number; attackSeconds: number; decaySeconds: number },
): GainNode {
  const envelope = gainNode(context, 0)
  const peakTime = start + shape.attackSeconds
  envelope.gain.setValueAtTime(0, start)
  envelope.gain.linearRampToValueAtTime(shape.peak, peakTime)
  envelope.gain.setTargetAtTime(0, peakTime, shape.decaySeconds)
  return envelope
}

// Strings ring longer the lower they are: twice as long two octaves down.
function ringSeconds(atMiddleC: number, frequency: number): number {
  return atMiddleC * Math.sqrt(261.63 / frequency)
}

// Two oscillators, the upper one an octave higher and quieter, so the
// sound starts bright and settles as the octave dies first.
function pianoTone(
  context: BaseAudioContext,
  frequency: number,
  start: number,
): Tone {
  const output = gainNode(context, 1)
  const decaySeconds = ringSeconds(0.9, frequency)
  const string = new OscillatorNode(context, { type: 'triangle', frequency })
  string
    .connect(
      struck(context, start, { peak: 0.3, attackSeconds: 0.004, decaySeconds }),
    )
    .connect(output)
  const octave = new OscillatorNode(context, { frequency: frequency * 2 })
  octave
    .connect(
      struck(context, start, {
        peak: 0.1,
        attackSeconds: 0.002,
        decaySeconds: decaySeconds / 3,
      }),
    )
    .connect(output)
  return { sources: [string, octave], output }
}

// A sawtooth through a filter that closes quickly, as a plucked string
// loses its upper harmonics first.
function guitarTone(
  context: BaseAudioContext,
  frequency: number,
  start: number,
): Tone {
  const string = new OscillatorNode(context, { type: 'sawtooth', frequency })
  const filter = new BiquadFilterNode(context, { type: 'lowpass', Q: 0.5 })
  filter.frequency.setValueAtTime(frequency * 8, start)
  filter.frequency.setTargetAtTime(frequency * 1.5, start, 0.12)
  const output = struck(context, start, {
    peak: 0.3,
    attackSeconds: 0.003,
    decaySeconds: ringSeconds(0.6, frequency),
  })
  string.connect(filter).connect(output)
  return { sources: [string], output }
}

function breath(context: BaseAudioContext): AudioBufferSourceNode {
  const buffer = new AudioBuffer({
    length: Math.ceil(context.sampleRate / 2),
    sampleRate: context.sampleRate,
  })
  const samples = buffer.getChannelData(0)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.random() * 2 - 1
  }
  return new AudioBufferSourceNode(context, { buffer, loop: true })
}

// A recorder's tone is mostly its fundamental, with a little of the
// octave and of the twelfth above it.
const RECORDER_HARMONICS = [0, 1, 0.28, 0.14, 0.04]
const recorderWaves = new WeakMap<BaseAudioContext, PeriodicWave>()

function recorderWave(context: BaseAudioContext): PeriodicWave {
  const made =
    recorderWaves.get(context) ??
    new PeriodicWave(context, {
      real: RECORDER_HARMONICS.map(() => 0),
      imag: RECORDER_HARMONICS,
    })
  recorderWaves.set(context, made)
  return made
}

// A held tone that the tongue starts: the breath arrives fast and a
// little too strong, the pitch comes up to the note with it, and a puff
// of air marks the start, which is most of what tells one note from the
// next. Under a slur the breath never stopped, so the note only begins.
function recorderTone(
  context: BaseAudioContext,
  frequency: number,
  start: number,
  isTongued: boolean,
): Tone {
  const output = gainNode(context, 0)
  output.gain.setValueAtTime(0, start)
  output.gain.linearRampToValueAtTime(isTongued ? 0.24 : 0.17, start + 0.025)
  output.gain.setTargetAtTime(0.17, start + 0.025, 0.06)
  const pipe = new OscillatorNode(context, {
    frequency,
    periodicWave: recorderWave(context),
  })
  if (isTongued) {
    pipe.detune.setValueAtTime(-20, start)
    pipe.detune.setTargetAtTime(0, start, 0.02)
  }
  pipe.connect(output)
  const puff = gainNode(context, 0)
  puff.gain.setValueAtTime(isTongued ? 0.7 : 0.1, start)
  puff.gain.setTargetAtTime(0.1, start, 0.03)
  const air = breath(context)
  air
    .connect(
      new BiquadFilterNode(context, {
        type: 'bandpass',
        frequency: frequency * 2,
        Q: 2,
      }),
    )
    .connect(puff)
    .connect(output)
  return { sources: [pipe, air], output }
}

const TIMBRES: Record<Instrument, Timbre> = {
  piano: { tone: pianoTone, releaseSeconds: 0.15, breathSeconds: 0 },
  recorder: { tone: recorderTone, releaseSeconds: 0.05, breathSeconds: 0.07 },
  guitar: { tone: guitarTone, releaseSeconds: 0.2, breathSeconds: 0 },
}

function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

export function startVoice(
  context: BaseAudioContext,
  destination: AudioNode,
  note: {
    instrument: Instrument
    midi: number
    start: number
    end: number
    // How loud it is beside music with no dynamic, which is 1 and what a
    // note that does not say is played at.
    level?: number
    // How a slur joins the note to its neighbours, when one does.
    slur?: { fromBefore: boolean; toNext: boolean }
  },
): Voice {
  const { tone, releaseSeconds, breathSeconds } = TIMBRES[note.instrument]
  const { level = 1 } = note
  const { sources, output } = tone(
    context,
    frequencyOf(note.midi),
    note.start,
    !note.slur?.fromBefore,
  )
  // The release has a gain of its own, so it fades from wherever the
  // attack or the decay has got to. It holds the note's loudness too.
  const release = gainNode(context, level)
  output.connect(release).connect(destination)
  for (const source of sources) source.start(note.start)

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
    const fade =
      pause > 0 ? Math.min(releaseSeconds, pause * 0.8) : releaseSeconds
    // An end that has already passed is moved to now, which would cut the
    // fade short: the note is let go no earlier than a moment from now.
    end = Math.max(time - pause, Math.min(time, context.currentTime + SOONEST))
    release.gain.cancelScheduledValues(0)
    release.gain.setValueAtTime(level, end)
    release.gain.linearRampToValueAtTime(0, end + fade)
    for (const source of sources) source.stop(end + fade)
  }
  releaseAt(note.end)

  return {
    releaseAt,
    cancel: () => {
      for (const source of sources) source.stop()
      release.disconnect()
    },
  }
}

// How far ahead of the audio clock a change is scheduled, so that it is
// still in the future when the audio thread reads it.
const SOONEST = 0.01

// Where every voice is mixed. The compressor holds down the peaks of a
// full chord, which would clip if they were only added up.
export function createMaster(context: BaseAudioContext): AudioNode {
  const master = gainNode(context, 0.35)
  master
    .connect(
      new DynamicsCompressorNode(context, {
        threshold: -20,
        ratio: 12,
        attack: 0.001,
      }),
    )
    .connect(context.destination)
  return master
}
