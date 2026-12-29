// The sound of each note in the Web Audio graph. The three sounds made
// here are synthesised, so playback needs nothing fetched and works
// offline; the others are played from recordings of the instrument.

import type { Instrument, Sound } from '@gakufu/core'
import { samplesOf, type Sample } from './samples.ts'
import { isSampled, OWN_SOUND, type SampledSound } from './sounds.ts'

// A note given to the audio graph.
export type Voice = {
  // Gives the note a new written end, in place of the one it had. A wind
  // note is let go a breath before it. It has no effect on a note that
  // has already been let go.
  releaseAt: (time: number) => void
  // Drops a note that hasn't started.
  cancel: () => void
}

// A note that has been started, and is still to be let go.
type Tone = { sources: AudioScheduledSourceNode[]; output: AudioNode }

type Timbre = {
  // Starts a MIDI note. `isTongued` is false for one a slur joins to the
  // note before it.
  tone: (
    context: BaseAudioContext,
    midi: number,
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
  midi: number,
  start: number,
): Tone {
  const frequency = frequencyOf(midi)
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
  string.start(start)
  octave.start(start)
  return { sources: [string, octave], output }
}

// A sawtooth through a filter that closes quickly, as a plucked string
// loses its upper harmonics first.
function guitarTone(
  context: BaseAudioContext,
  midi: number,
  start: number,
): Tone {
  const frequency = frequencyOf(midi)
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
  string.start(start)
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
  midi: number,
  start: number,
  isTongued: boolean,
): Tone {
  const frequency = frequencyOf(midi)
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
  pipe.start(start)
  air.start(start)
  return { sources: [pipe, air], output }
}

// How much louder or softer each sampled sound is played than it was
// recorded, so that a note of it is about as loud as a note made here.
const SAMPLED_GAIN: Record<SampledSound, number> = {
  'grand-piano': 1.8,
  'nylon-guitar': 0.6,
  'steel-guitar': 2.6,
  'baroque-recorder': 1,
  flute: 1,
}

// A note a slur joins to the one before it starts this far into its
// recording, past the tonguing, and comes in over this long.
const PAST_TONGUING_SECONDS = 0.12
const SLURRED_IN_SECONDS = 0.03

// The recording nearest a note, the lower of two that are as near.
function nearest(samples: Sample[], midi: number): Sample {
  return samples.reduce((best, sample) =>
    Math.abs(best.midi - midi) <= Math.abs(sample.midi - midi) ? best : sample,
  )
}

// A note played from the recording nearest it, faster or slower by as
// much as it is higher or lower. A held note goes round the part of the
// recording made for that until it is let go.
function sampledTone(sound: SampledSound, samples: Sample[]): Timbre['tone'] {
  return (context, midi, start, isTongued) => {
    const sample = nearest(samples, midi)
    const { buffer, roundFrom } = sample
    const source = new AudioBufferSourceNode(context, {
      buffer,
      playbackRate: 2 ** ((midi - sample.midi) / 12),
      ...(roundFrom === undefined
        ? {}
        : { loop: true, loopStart: roundFrom, loopEnd: buffer.duration }),
    })
    const output = gainNode(context, SAMPLED_GAIN[sound])
    if (isTongued || roundFrom === undefined) {
      source.start(start)
    } else {
      output.gain.setValueAtTime(0, start)
      output.gain.linearRampToValueAtTime(
        SAMPLED_GAIN[sound],
        start + SLURRED_IN_SECONDS,
      )
      source.start(start, Math.min(PAST_TONGUING_SECONDS, roundFrom))
    }
    source.connect(output)
    return { sources: [source], output }
  }
}

const TIMBRES: Record<Instrument, Timbre> = {
  piano: { tone: pianoTone, releaseSeconds: 0.15, breathSeconds: 0 },
  recorder: { tone: recorderTone, releaseSeconds: 0.05, breathSeconds: 0.07 },
  guitar: { tone: guitarTone, releaseSeconds: 0.2, breathSeconds: 0 },
}

// How a sound's notes are made. A sampled sound is let go, and breathes,
// as the sound made here for its instrument does; until its recordings
// have been fetched its notes are that sound's.
function timbreOf(sound: Sound): Timbre {
  if (!isSampled(sound)) return TIMBRES[sound]
  const own = TIMBRES[OWN_SOUND[sound]]
  const samples = samplesOf(sound)
  return samples ? { ...own, tone: sampledTone(sound, samples) } : own
}

function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

export function startVoice(
  context: BaseAudioContext,
  destination: AudioNode,
  note: {
    sound: Sound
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
  const { tone, releaseSeconds, breathSeconds } = timbreOf(note.sound)
  const { level = 1 } = note
  const { sources, output } = tone(
    context,
    note.midi,
    note.start,
    !note.slur?.fromBefore,
  )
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
