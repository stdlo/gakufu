// What the browser test runs in the page: the player as the app uses it,
// with a tap on what it sends to the speakers, and each voice rendered
// straight to samples.

import { odeToJoy, performScore, type Sound } from '@gakufu/core'
import { openSoundfont, type Soundfont } from '@gakufu/soundfont'
import {
  soundfontBytes,
  type WrittenSample,
  type Zone,
} from '../../../soundfont/test/soundfontFile.ts'
import { bringLayers, forgetFont } from '../../src/imported.ts'
import { areReady, isSampled, Player } from '../../src/index.ts'
import { layersFor, startLayers } from '../../src/layers.ts'
import { fetchSamples } from '../../src/samples.ts'
import { createMaster, startVoice } from '../../src/voices.ts'

const player = new Player()
const ode = performScore(odeToJoy())
player.load(ode)

let started = 0
let speakers: AnalyserNode | undefined
// What the player's listener found each time it was called.
const told: boolean[] = []
player.onPlayingChange(() => told.push(player.isPlaying))

const startOscillator = OscillatorNode.prototype.start
OscillatorNode.prototype.start = function start(when) {
  started += 1
  startOscillator.call(this, when)
}

// The compressor is the player's last node before the speakers.
class TappedCompressor extends DynamicsCompressorNode {
  constructor(context: BaseAudioContext, options?: DynamicsCompressorOptions) {
    super(context, options)
    if (context instanceof AudioContext) {
      speakers = new AnalyserNode(context, { fftSize: 32768 })
      this.connect(speakers)
    }
  }
}
window.DynamicsCompressorNode = TappedCompressor

function peakOf(samples: Float32Array): number {
  return samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)
}

function observe() {
  const samples = new Float32Array(speakers?.fftSize ?? 0)
  speakers?.getFloatTimeDomainData(samples)
  return {
    position: player.position,
    isPlaying: player.isPlaying,
    told: [...told],
    contextTime: speakers?.context.currentTime ?? 0,
    oscillatorsStarted: started,
    // The loudest sample of the last two thirds of a second or so.
    peak: peakOf(samples),
  }
}

// Fetches a sound's recordings, when it is played from recordings.
async function fetched(sound: Sound, context: BaseAudioContext) {
  if (isSampled(sound)) await fetchSamples(sound, context.sampleRate)
}

// Renders two seconds of one sound's notes, all started together at a
// tenth of a second and let go a second later. A sampled sound is played
// from its recordings, unless it is to be heard before they are fetched.
async function render(sound: Sound, midis: number[], isFetched = true) {
  const context = new OfflineAudioContext(1, 2 * 44100, 44100)
  if (isFetched) await fetched(sound, context)
  const master = createMaster(context)
  for (const midi of midis) {
    // The end is moved after the note is made, as a new speed moves it.
    startVoice(context, master, {
      sound,
      midi,
      start: 0.1,
      end: 0.4,
    }).releaseAt(1.1)
  }
  const buffer = await context.startRendering()
  const samples = buffer.getChannelData(0)
  const jumps = samples.map((value, index) => value - (samples[index - 1] ?? 0))
  const between = (from: number, to: number) => [from * 44100, to * 44100]
  return {
    before: peakOf(samples.subarray(...between(0, 0.1))),
    peak: peakOf(samples),
    // The largest step from one sample to the next, which a click raises:
    // while the note holds, and from before any instrument's release
    // starts until all have ended.
    holdingJump: peakOf(jumps.subarray(...between(0.9, 1.0))),
    releaseJump: peakOf(jumps.subarray(...between(1.02, 1.5))),
    after: peakOf(samples.subarray(...between(1.4, 2))),
  }
}

function loudnessOf(samples: Float32Array): number {
  const squares = samples.reduce((sum, value) => sum + value * value, 0)
  return Math.sqrt(squares / samples.length)
}

// Renders two notes of one length, one straight after the other, slurred
// together or not, and says how loud the first is while it holds and how
// loud the last moments before the second are.
async function renderRun(sound: Sound, seconds: number, isSlurred: boolean) {
  const context = new OfflineAudioContext(1, 2 * 44100, 44100)
  await fetched(sound, context)
  const master = createMaster(context)
  const join = 0.1 + seconds
  startVoice(context, master, {
    sound,
    midi: 72,
    start: 0.1,
    end: join,
    ...(isSlurred ? { slur: { fromBefore: false, toNext: true } } : {}),
  })
  startVoice(context, master, {
    sound,
    midi: 74,
    start: join,
    end: join + seconds,
    ...(isSlurred ? { slur: { fromBefore: true, toNext: false } } : {}),
  })
  const samples = (await context.startRendering()).getChannelData(0)
  const between = (from: number, to: number) =>
    samples.subarray(Math.round(from * 44100), Math.round(to * 44100))
  return {
    held: loudnessOf(between(0.1 + seconds * 0.4, 0.1 + seconds * 0.7)),
    join: loudnessOf(between(join - 0.006, join)),
  }
}

// How much of one pitch is in some samples.
function amountOf(samples: Float32Array, midi: number): number {
  const turn = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / 44100
  let real = 0
  let imaginary = 0
  samples.forEach((value, index) => {
    real += value * Math.cos(turn * index)
    imaginary += value * Math.sin(turn * index)
  })
  return Math.hypot(real, imaginary) / samples.length
}

// What is heard of a note that starts at a tenth of a second and is held for
// some seconds: how loud it is soon after it starts, a second in, and just
// before it is let go; the largest step from one sample to the next in its
// first second and a half and from then until it is let go; and which of its
// pitch and the semitones either side of it the sound has most of.
function heardOf(samples: Float32Array, midi: number, seconds: number) {
  const end = 0.1 + seconds
  const between = (from: number, to: number) =>
    samples.subarray(Math.round(from * 44100), Math.round(to * 44100))
  const jumps = samples.map((value, index) => value - (samples[index - 1] ?? 0))
  const jumpBetween = (from: number, to: number) =>
    peakOf(jumps.subarray(Math.round(from * 44100), Math.round(to * 44100)))
  const pitches = [midi - 1, midi, midi + 1].map((pitch) => ({
    pitch,
    amount: amountOf(between(0.6, 1.1), pitch),
  }))
  return {
    peak: peakOf(samples),
    soon: loudnessOf(between(0.4, 0.7)),
    later: loudnessOf(between(1.1, 1.4)),
    last: loudnessOf(between(end - 0.5, end - 0.2)),
    firstJump: jumpBetween(0.3, 1.6),
    laterJump: jumpBetween(1.6, end - 0.2),
    pitch: pitches.toSorted((a, b) => b.amount - a.amount)[0]?.pitch,
  }
}

// Renders one note of a sound by itself.
async function renderHeld(sound: Sound, midi: number, seconds: number) {
  const context = new OfflineAudioContext(1, (seconds + 1) * 44100, 44100)
  await fetched(sound, context)
  const end = 0.1 + seconds
  startVoice(context, context.destination, { sound, midi, start: 0.1, end })
  const samples = (await context.startRendering()).getChannelData(0)
  return heardOf(samples, midi, seconds)
}

// Renders one note of a sound for two seconds, whose pitch goes up by so many
// half steps between a second and a second and a tenth in. Gives which half
// step the sound has most of before and after, and how loud it is there.
async function renderBent(sound: Sound, midi: number, by: number) {
  const context = new OfflineAudioContext(1, 3 * 44100, 44100)
  await fetched(sound, context)
  const bends = [{ from: 1.1, to: 1.2, by }]
  const note = { sound, midi, start: 0.1, end: 2.1, bends }
  startVoice(context, context.destination, note)
  const samples = (await context.startRendering()).getChannelData(0)
  return [0.6, 1.3].map((from) => {
    const part = samples.subarray(from * 44100, (from + 0.4) * 44100)
    const pitches = Array.from({ length: by + 3 }, (_, index) => ({
      pitch: midi - 1 + index,
      amount: amountOf(part, midi - 1 + index),
    }))
    const [most] = pitches.toSorted((a, b) => b.amount - a.amount)
    return { pitch: most?.pitch, loudness: loudnessOf(part) }
  })
}

const TONES = {
  'tones.sf2': new URL(
    '../../../soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
  'tones.sf3': new URL(
    '../../../soundfont/test/fixtures/tones.sf3',
    import.meta.url,
  ),
}

// One of the soundfonts made for the tests, or one with a single sound, made
// of what is given, so many times over.
async function fontOf(
  made:
    | keyof typeof TONES
    | { zone: Zone; sample: WrittenSample; times?: number },
): Promise<Soundfont> {
  if (typeof made === 'string') {
    const response = await fetch(TONES[made])
    return openSoundfont(new File([await response.blob()], made))
  }
  const bytes = soundfontBytes({
    presets: [{ name: 'One', program: 0, zones: [[[41, 0]]] }],
    instruments: [Array<Zone>(made.times ?? 1).fill([...made.zone, [53, 0]])],
    samples: [made.sample],
  })
  return openSoundfont(new File([bytes], 'made.sf2'))
}

// Brings what one note of a soundfont's sound is played from.
async function bringNote(
  made: Parameters<typeof fontOf>[0],
  program: number,
  note: { midi: number; velocity?: number },
) {
  const font = await fontOf(made)
  const sound = font.presets.find((preset) => preset.program === program)
  if (!sound) throw new Error(`No sound ${program}`)
  await bringLayers([{ sound, font, notes: [note] }])
  return sound
}

// Renders one note of a soundfont's sound by itself.
async function renderImported(
  made: Parameters<typeof fontOf>[0],
  program: number,
  note: { midi: number; velocity?: number },
  seconds: number,
) {
  const sound = await bringNote(made, program, note)
  const context = new OfflineAudioContext(1, (seconds + 1) * 44100, 44100)
  startLayers(context, context.destination, layersFor(sound, note) ?? [], {
    midi: note.midi,
    start: 0.1,
    end: 0.1 + seconds,
    level: 1,
    breathSeconds: 0,
  })
  const samples = (await context.startRendering()).getChannelData(0)
  return {
    ...heardOf(samples, note.midi, seconds),
    // Every tenth of a second, from the first of the note.
    levels: Array.from({ length: (seconds + 0.5) * 10 }, (_, tenth) =>
      loudnessOf(samples.subarray((tenth + 1) * 4410, (tenth + 2) * 4410)),
    ),
  }
}

// Why the notes of a sound can't be brought, in the words the user is told.
function refusalOf(
  made: Parameters<typeof fontOf>[0],
): Promise<string | undefined> {
  return bringNote(made, 0, { midi: 60 }).then(
    () => undefined,
    (error: unknown) => (error instanceof Error ? error.message : undefined),
  )
}

// Which of two notes, one after the other, are ready to be played once the
// first has been brought, and once its soundfont has been let go of.
async function readyAfter(first: number, second: number) {
  const sound = await bringNote('tones.sf2', 0, { midi: first })
  const ready = () =>
    [first, second].map((midi) =>
      areReady([{ instrument: 'piano', sound, midi }]),
    )
  const brought = ready()
  forgetFont(sound.font)
  return { brought, forgotten: ready() }
}

// Gives the player Ode to Joy in a soundfont's sound that was not brought.
async function loadUnbrought(): Promise<void> {
  const [sound] = (await fontOf('tones.sf2')).presets
  if (!sound) throw new Error('No sound')
  player.load({ ...ode, notes: ode.notes.map((note) => ({ ...note, sound })) })
}

const page = {
  player,
  observe,
  render,
  renderRun,
  renderHeld,
  renderBent,
  renderImported,
  refusalOf,
  readyAfter,
  loadUnbrought,
}

declare global {
  interface Window {
    playback: typeof page
  }
}

window.playback = page
document
  .querySelector('button')
  ?.addEventListener('click', () => void player.play())
