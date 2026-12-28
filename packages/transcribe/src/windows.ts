// Takes a recording through the model, which hears exactly two seconds at
// a time: in windows that overlap, each giving up the frames at its ends,
// where it has not heard what comes before or after.

import { KEYS, type Likelihoods } from './likelihoods.ts'

// The model hears sound at this many samples a second,
export const SAMPLE_RATE = 22050
// and gives one frame for every 256 of them.
const FRAME_SAMPLES = 256
const WINDOW_FRAMES = 172
export const WINDOW_SAMPLES = 2 * SAMPLE_RATE - FRAME_SAMPLES
// The frames given up at each end of a window.
const EDGE_FRAMES = 15
const KEPT_FRAMES = WINDOW_FRAMES - 2 * EDGE_FRAMES
// How far on each window starts from the one before.
const STEP_SAMPLES = WINDOW_SAMPLES - 2 * EDGE_FRAMES * FRAME_SAMPLES

// One window of sound through the model: its 172 frames.
export type Hear = (window: Float32Array) => Promise<Likelihoods>

// When a frame of a whole recording is, in seconds from its start. The
// frames a window keeps are a little longer than its step, so each window
// starts that much before the last frame of the one before would end.
export function frameSeconds(frame: number): number {
  const early = KEPT_FRAMES * FRAME_SAMPLES - STEP_SAMPLES
  const windows = Math.floor(frame / KEPT_FRAMES)
  return (frame * FRAME_SAMPLES - windows * early) / SAMPLE_RATE
}

// The likelihoods for a whole recording at the model's sample rate.
// `onProgress` is told how much is done, from 0 to 1, before each window.
export async function likelihoodsOf(
  audio: Float32Array,
  hear: Hear,
  onProgress: (share: number) => void,
): Promise<Likelihoods> {
  // As many as the windows keep for its length, so that it is heard to its
  // very end.
  const frames = Math.floor((audio.length * KEPT_FRAMES) / STEP_SAMPLES)
  const sounding = new Float32Array(frames * KEYS)
  const starting = new Float32Array(frames * KEYS)
  const windows = Math.ceil(frames / KEPT_FRAMES)
  for (let index = 0; index < windows; index += 1) {
    onProgress(index / windows)
    // The first window starts before the recording, in silence, so that
    // the frames it keeps start with the recording.
    const from = index * STEP_SAMPLES - EDGE_FRAMES * FRAME_SAMPLES
    const window = new Float32Array(WINDOW_SAMPLES)
    const heard = audio.subarray(Math.max(0, from), from + WINDOW_SAMPLES)
    window.set(heard, Math.max(0, -from))
    const likelihoods = await hear(window)
    const at = index * KEPT_FRAMES * KEYS
    const kept = [EDGE_FRAMES * KEYS, (WINDOW_FRAMES - EDGE_FRAMES) * KEYS]
    const room = sounding.length - at
    sounding.set(likelihoods.sounding.subarray(...kept).subarray(0, room), at)
    starting.set(likelihoods.starting.subarray(...kept).subarray(0, room), at)
  }
  onProgress(1)
  return { sounding, starting }
}
