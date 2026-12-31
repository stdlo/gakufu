// What a place and the app say to each other, in JSON.

// The version of the protocol. A place's description names the one it
// speaks, and so does each of its refusals, and the app uses no place that
// speaks another: what is signed, what is sealed, and these answers may
// each differ in the next.
export const PROTOCOL = 1

// `GET /v1/place`: what the app checks before it uses a place.
export type Description = {
  protocol: number
  // The address the place takes itself to be at. Every signed request is
  // signed for it, so the app uses a place only at the address it states.
  address: string
}

// What syncs beside the scores: a book kept as pages, what is written on one of
// its pages, and the scan of a score. The id of each begins with what it is and
// a dot, which no score's does, so that a place can tell them from scores.
export const BESIDE_KINDS = ['book', 'marks', 'scan'] as const
export type BesideKind = (typeof BESIDE_KINDS)[number]

export function besideKindOf(id: string): BesideKind | undefined {
  return BESIDE_KINDS.find((kind) => id.startsWith(`${kind}.`))
}

// One line of `GET /v1/library?since=<n>`: a score that was written or
// deleted, with the number of that change among all of its owner's.
export type Change = { id: string; rev: number; seq: number; deleted: boolean }

export type Changes = {
  changes: Change[]
  // The number of the owner's last change, listed or not. One below the
  // number asked from says the place no longer has what it had.
  seq: number
  // The id the place's store made for itself when it was made. Another id
  // than the one last seen says the store is not the one that was synced
  // with: it was lost and made again, whatever it has been given since.
  store: string
  // Whether the place knows the key that asks: it has been made known
  // there, or has written there.
  known: boolean
  // Said to a known key alone, and by no place from before there were any.
  features?: FeaturesOn
}

// The features the app is trying that an admin has set, each by the app's name
// for it, with whether it is on for the key that asks.
export type FeaturesOn = Record<string, boolean>

// Whom a feature is on for: nobody, the admin who set it, or everyone who syncs
// with the place.
export const TRIED_BY = ['nobody', 'me', 'everyone'] as const
export type TriedBy = (typeof TRIED_BY)[number]

// `GET /v1/features`, which only an admin is given: whom each feature that was
// set is on for, by its name.
export type FeaturesSet = Record<string, TriedBy>

// The most changes one answer lists. An answer of this many has more after it.
export const MOST_CHANGES = 500

// The most bytes of a file in one of its parts, before it is sealed. A part is
// a request of its own, so it is small enough for a slow network to send
// before a request is given up, and large enough that a book takes few.
export const FILE_PART_BYTES = 4 * 1024 * 1024

// How many bytes sealing adds to what is sealed.
export const SEAL_BYTES = 28

// The most parts of one file, which is one of about a thousand megabytes.
export const MOST_PARTS = 250

// The most files one score names. The names stand in the address of a write,
// which Cloudflare takes 16 KB of.
export const MOST_NAMED = 400

// `GET /v1/files/<id>`: how much of a file a place has.
export type FileHeld = {
  // How many parts the file has.
  parts: number
  // Those that are there, each by its number from 1, in order.
  held: number[]
}

// `GET /v1/files`: the ids of the files that something of the key's names and
// that the place does not have whole, as after it lost some of its bytes.
export type FilesLacking = { lacking: string[] }

// `GET /v1/room`: what the key that asks uses of a place.
export type Room = {
  // The bytes of its scores and its files, and the most it may use.
  used: number
  limit: number
  // What is not files has a limit of its own.
  scores: ScoreRoom
  // Whether the place keeps files at all.
  hasFiles: boolean
  isAdmin: boolean
}

// What a key uses for its scores and all that syncs beside them, but for files:
// the bytes, with what each held before its last writes, and how many they are.
export type ScoreRoom = {
  used: number
  limit: number
  count: number
  most: number
}

// One account, as an admin is told of it. Times are seconds of the place's
// clock, and `seen` is to the hour.
export type Person = {
  key: string
  joined: number
  seen?: number
  // How many scores it has, not counting what syncs beside them.
  scores: number
  // The bytes of the account's scores and files, and the most it may use.
  used: number
  limit: number
  scoreRoom: ScoreRoom
  isBlocked: boolean
  isAdmin: boolean
  // The hash of the invite code that let it in, and the name that code
  // carried, sealed, where it had them.
  invite?: string
  name?: string
  // The name an admin has given it since, sealed, which goes before that one.
  given?: string
}

// An invite code that nobody has used, by its hash.
export type Invited = { hash: string; made: number; name?: string }

// `GET /v1/people`, which only an admin is given.
export type People = {
  // The bytes everyone uses together, and the most, for a place that keeps
  // files.
  used: number
  limit?: number
  people: Person[]
  invites: Invited[]
}

// How long what is left at a place for a person's new device can be taken,
// in seconds.
export const HANDOVER_LASTS = 300

// `GET /v1/handover/<name>`: whether a device has taken what was left.
export type HandoverStanding = { taken: boolean }

// Why a place refused, of the reasons the app says in words of its own.
export const REASONS = [
  // The request was signed at a time too far from the place's clock.
  'clock',
  // The place does not know the key, and no invite code came with it.
  'noNewKeys',
  // The place has blocked the key.
  'blocked',
  // The place keeps no files: it was given no bucket and no folder.
  'noFiles',
  // The key, or the place as a whole, has no more room for files.
  'roomFull',
  'serverFull',
  // As many parts of files were sent as the place takes in a day.
  'manyFiles',
  // Everyone together has used up what the place's free database does in a day.
  'dayOver',
  // The place does not have a file that was asked for, or does not have one
  // whole that a score names.
  'noFile',
  // No such invite code was made, or it has let someone in already.
  'wrongInvite',
  'usedInvite',
  // Too many codes were tried from the same network in the last minute.
  'tooManyTries',
  // Nothing is left under that name for a new device: it never was, another
  // device has taken it, or its time is up.
  'noHandover',
] as const
export type Reason = (typeof REASONS)[number]

// What a refusal's body is: why, for a log, the version the place speaks,
// and the revision the score is at when the write named another.
export type Refused = {
  error: string
  protocol: number
  reason?: Reason
  rev?: number
}
