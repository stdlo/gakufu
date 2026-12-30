// What a place holds, at most: for one key, but where it says for everyone.
export type Limits = {
  // Scores that are not deleted.
  scores: number
  // The bytes of one sealed score.
  scoreBytes: number
  // The bytes of everything of the key's: its scores, and what each held
  // before its last writes.
  bytes: number
  // The bytes past which a file of the key's is refused: its files, and
  // `bytes` of it. An admin may set another for one key.
  person: number
  // The same of everyone's together.
  everyone: number
  // The files of the key's, whatever their size.
  files: number
  // The parts of files that are sent in a day, by one key and by everyone.
  personPutsADay: number
  putsADay: number
}

export type Settings = {
  // The address people reach the place at, where that is not the address a
  // request arrives with: behind a proxy that takes HTTPS, or another name.
  // Every request is signed for the place's address.
  address: string | undefined
  // Whether every request comes through a proxy that says in
  // `X-Forwarded-For` whom it had it from. Node only.
  isBehindProxy: boolean
  limits: Limits
}

// What a place is told by its environment, on either runtime.
export type Environment = Record<string, unknown>

export function readSettings(env: Environment): Settings {
  return {
    address: address(env),
    isBehindProxy: yesOrNo(env, 'PLACE_BEHIND_PROXY'),
    limits: {
      scores: wholeNumber(env, 'PLACE_MOST_SCORES', 2000),
      scoreBytes: wholeNumber(env, 'PLACE_SCORE_BYTES', 512 * 1024),
      bytes: wholeNumber(env, 'PLACE_KEY_BYTES', 20 * 1024 * 1024),
      person: wholeNumber(env, 'PLACE_PERSON_BYTES', 900_000_000),
      everyone: wholeNumber(env, 'PLACE_ALL_BYTES', 9_500_000_000),
      files: wholeNumber(env, 'PLACE_MOST_FILES', 20_000),
      personPutsADay: wholeNumber(env, 'PLACE_PERSON_PARTS_A_DAY', 2000),
      putsADay: wholeNumber(env, 'PLACE_PARTS_A_DAY', 5000),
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

function yesOrNo(env: Environment, name: string): boolean {
  const value = text(env, name) ?? 'no'
  if (value !== 'yes' && value !== 'no') {
    throw new Error(`${name} must be yes or no`)
  }
  return value === 'yes'
}

function wholeNumber(env: Environment, name: string, fallback: number): number {
  const value = Number(text(env, name) ?? fallback)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a whole number from 1`)
  }
  return value
}
