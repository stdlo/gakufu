// The sound of each instrument, synthesised in the Web Audio graph so
// playback needs no samples and works offline.

import type { Instrument } from '@gakufu/core'

// A note given to the audio graph.
export type Voice = {
  // Lets the note go at a time, in place of the end it had. It has no
  // effect on a note that has already been let go.
  releaseAt: (time: number) => void
  // Drops a note that hasn't started.
  cancel: () => void
}

type Tone = { sources: AudioScheduledSourceNode[]; output: AudioNode }

type Timbre = {
  tone: (context: BaseAudioContext, frequency: number, start: number) => Tone
  releaseSeconds: number
}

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

// A nearly pure tone that holds, with a little breath noise around it.
function recorderTone(
  context: BaseAudioContext,
  frequency: number,
  start: number,
): Tone {
  const output = gainNode(context, 0)
  output.gain.setValueAtTime(0, start)
  output.gain.linearRampToValueAtTime(0.2, start + 0.04)
  const pipe = new OscillatorNode(context, { type: 'triangle', frequency })
  pipe.connect(output)
  const air = breath(context)
  air
    .connect(new BiquadFilterNode(context, { type: 'bandpass', frequency }))
    .connect(gainNode(context, 0.15))
    .connect(output)
  return { sources: [pipe, air], output }
}

const TIMBRES: Record<Instrument, Timbre> = {
  piano: { tone: pianoTone, releaseSeconds: 0.15 },
  recorder: { tone: recorderTone, releaseSeconds: 0.06 },
  guitar: { tone: guitarTone, releaseSeconds: 0.2 },
}

function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

export function startVoice(
  context: BaseAudioContext,
  destination: AudioNode,
  note: { instrument: Instrument; midi: number; start: number; end: number },
): Voice {
  const { tone, releaseSeconds } = TIMBRES[note.instrument]
  const { sources, output } = tone(context, frequencyOf(note.midi), note.start)
  // The release has a gain of its own, so it fades from wherever the
  // attack or the decay has got to.
  const release = gainNode(context, 1)
  output.connect(release).connect(destination)
  for (const source of sources) source.start(note.start)

  let end = Infinity
  const releaseAt = (time: number) => {
    if (end <= context.currentTime) return
    end = time
    release.gain.cancelScheduledValues(0)
    release.gain.setValueAtTime(1, end)
    release.gain.linearRampToValueAtTime(0, end + releaseSeconds)
    for (const source of sources) source.stop(end + releaseSeconds)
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
