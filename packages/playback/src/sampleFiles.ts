// Where the recordings of each sampled sound are, as the app's build names
// them, and how many bytes they are together.

import type { SampledSound } from './sounds.ts'

export type SampleFiles = {
  bytes: number
  files: { midi: number; address: string }[]
}

// The build puts them in, from the list of what it fetches.
declare const __SAMPLES__: Record<SampledSound, SampleFiles>

export function sampleFilesOf(sound: SampledSound): SampleFiles {
  return __SAMPLES__[sound]
}
