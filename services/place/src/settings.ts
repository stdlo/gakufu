// What a place holds for one key, at most.
type Limits = {
  // Scores that are not deleted.
  scores: number
  // The bytes of one sealed score.
  scoreBytes: number
  // The bytes of everything of the key's: its scores, and what each held
  // before its last writes.
  bytes: number
}

export type Settings = {
  // The address people reach the place at, where that is not the address a
  // request arrives with: behind a proxy that takes HTTPS, or another name.
  // Every request is signed for the place's address.
  address: string | undefined
  // What the app shows a person before they take the place as theirs.
  name: string
  // How many keys it keeps scores for. Keys cost nothing to make, so this
  // is what bounds the room a place can be made to give.
  mostKeys: number
  limits: Limits
}

// What a place is told by its environment, on either runtime.
export type Environment = Record<string, unknown>

// A place is one person's own until it is told to take more, so that no
// stranger who learns its address has room there.
export function readSettings(env: Environment): Settings {
  return {
    address: address(env),
    name: text(env, 'PLACE_NAME') ?? 'A Gakufu place',
    mostKeys: wholeNumber(env, 'PLACE_MOST_KEYS', 1),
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

function address(env: Environment): string | undefined {
  const value = text(env, 'PLACE_ADDRESS')
  if (value !== undefined && URL.parse(value)?.origin !== value) {
    throw new Error('PLACE_ADDRESS must be an address with no path')
  }
  return value
}

function wholeNumber(env: Environment, name: string, fallback: number): number {
  const value = Number(text(env, name) ?? fallback)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a whole number from 1`)
  }
  return value
}
