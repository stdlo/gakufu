// What a place and the app say to each other, in JSON.

// The version of the protocol, which a place's description names.
export const PROTOCOL = 'gakufu-1'

// What a place holds for one key, at most.
export type Limits = {
  // Scores that are not deleted.
  scores: number
  // The bytes of one sealed score.
  scoreBytes: number
  // The bytes of everything of the key's: its scores, and what each held
  // before its last writes.
  bytes: number
}

// `GET /v1/place`: what the app shows before a person takes a place as theirs.
export type Description = {
  protocol: typeof PROTOCOL
  name: string
  // Whether it takes published scores. No place does yet.
  publishing: 'open' | 'invited' | 'off'
  limits: Limits
  // How to reach whoever runs it, when they have said.
  contact: string
}

// One line of `GET /v1/library?since=<n>`: a score that was written or
// deleted, with the number of that change among all of its owner's.
export type Change = { id: string; rev: number; seq: number; deleted: boolean }

export type Changes = {
  changes: Change[]
  // The number of the last change listed, to ask from the next time.
  seq: number
}

// The most changes one answer lists. An answer of this many has more after it.
export const MOST_CHANGES = 500

// What a refusal's body is: why, for a log, and the revision the score is at
// when the write named another.
export type Refused = { error: string; rev?: number }
