import type { Limits } from '@gakufu/place/protocol'

export type Settings = {
  // What the app shows a person before they take the place as theirs.
  name: string
  // How to reach whoever runs it.
  contact: string
  // How many keys it keeps scores for. Keys cost nothing to make, so this
  // is what bounds the room a place can be made to give.
  mostKeys: number
  limits: Limits
}

// What a place is told by its environment, on either runtime.
export type Environment = Record<string, unknown>

// The defaults fit Cloudflare's free database of 500 MB: 25 keys of 20 MB.
export function readSettings(env: Environment): Settings {
  return {
    name: text(env, 'PLACE_NAME') ?? 'A Gakufu place',
    contact: text(env, 'PLACE_CONTACT') ?? '',
    mostKeys: wholeNumber(env, 'PLACE_MOST_KEYS', 25),
    limits: {
      scores: wholeNumber(env, 'PLACE_MOST_SCORES', 2000),
      scoreBytes: wholeNumber(env, 'PLACE_SCORE_BYTES', 512 * 1024),
      bytes: wholeNumber(env, 'PLACE_KEY_BYTES', 20 * 1024 * 1024),
    },
  }
}

function text(env: Environment, name: string): string | undefined {
  const value = env[name]
  return typeof value === 'string' && value !== '' ? value : undefined
}

function wholeNumber(env: Environment, name: string, fallback: number): number {
  const value = Number(text(env, name) ?? fallback)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a whole number from 1`)
  }
  return value
}
