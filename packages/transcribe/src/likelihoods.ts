// What the model says of a recording: for each moment and each key of a
// piano, how likely it is that the note sounds, and that it starts.

// The model hears the 88 keys of a piano, from A0 up.
export const KEYS = 88
export const LOWEST_MIDI = 21

export type Likelihoods = {
  // One number for each frame and key, frame after frame, from 0 to 1.
  sounding: Float32Array
  starting: Float32Array
}

export function frameCount({ sounding }: Likelihoods): number {
  return sounding.length / KEYS
}
