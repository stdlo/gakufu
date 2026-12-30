// Words that are another way to write a mark the score holds, as "sfz",
// "Ped.", "8va", "D.C. al Fine", and "rit." are. A file that has them is read
// as having the mark, so that it is played and not just shown.

import {
  DYNAMICS,
  OCTAVE_LINE_KINDS,
  type Dynamic,
  type Jump,
  type MeasureMeta,
  type OctaveLineKind,
} from './model.ts'
import { areAboutSpeed } from './tempoWords.ts'

export type SpelledMark =
  | { mark: 'dynamic'; dynamic: Dynamic }
  // "Ped.", and the star where the foot lifts.
  | { mark: 'pedal'; type: 'start' | 'stop' }
  // An octave line, which runs up to its "loco".
  | { mark: 'octaveLine'; kind: OctaveLineKind }
  | { mark: 'octaveLineEnd' }
  | { mark: 'jump'; said: Partial<MeasureMeta> }
  | { mark: 'tempo' }

// The words of a jump as files write them, without their dots, spaces,
// and capitals.
const JUMPS_BY_WORDS: Record<string, Jump> = {
  dc: 'dc',
  dacapo: 'dc',
  dcalfine: 'dcAlFine',
  dacapoalfine: 'dcAlFine',
  dcalcoda: 'dcAlCoda',
  dacapoalcoda: 'dcAlCoda',
  ds: 'ds',
  dalsegno: 'ds',
  dsalfine: 'dsAlFine',
  dalsegnoalfine: 'dsAlFine',
  dsalcoda: 'dsAlCoda',
  dalsegnoalcoda: 'dsAlCoda',
}

// What words say about a jump, if anything.
export function spelledJump(words: string): Partial<MeasureMeta> | undefined {
  const said = words.toLowerCase().replaceAll(/[^a-z]/g, '')
  if (said === 'fine') return { fine: true }
  if (said === 'tocoda') return { toCoda: true }
  const jump = JUMPS_BY_WORDS[said]
  return jump ? { jump } : undefined
}

// The mark that words are another way to write, or undefined for words that
// are only words.
export function spelledMark(words: string): SpelledMark | undefined {
  const dynamic = DYNAMICS.find((one) => one === words)
  if (dynamic) return { mark: 'dynamic', dynamic }
  const lower = words.toLowerCase()
  if (/^ped\.?$/.test(lower)) return { mark: 'pedal', type: 'start' }
  if (words === '*') return { mark: 'pedal', type: 'stop' }
  const kind = OCTAVE_LINE_KINDS.find((one) => one === lower)
  if (kind) return { mark: 'octaveLine', kind }
  if (lower === 'loco') return { mark: 'octaveLineEnd' }
  const said = spelledJump(words)
  if (said) return { mark: 'jump', said }
  return areAboutSpeed(words) ? { mark: 'tempo' } : undefined
}
