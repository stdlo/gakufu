// What a place and the app say to each other, in JSON.

// The version of the protocol. A place's description names the one it
// speaks, and so does each of its refusals, and the app uses no place that
// speaks another: what is signed, what is sealed, and these answers may
// each differ in the next.
export const PROTOCOL = 1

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
  protocol: number
  // The address the place takes itself to be at. Every signed request is
  // signed for it, so the app uses a place only at the address it states.
  address: string
  // The id its store made for itself when it was made, as `Changes` gives
  // it.
  store: string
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
}

// The most changes one answer lists. An answer of this many has more after it.
export const MOST_CHANGES = 500

// Why a place refused, of the reasons the app says in words of its own:
// the request was signed at a time too far from the place's clock, the
// place takes no key it does not know, or it has blocked this one.
export type Reason = 'clock' | 'noNewKeys' | 'blocked'

// What a refusal's body is: why, for a log, the version the place speaks,
// and the revision the score is at when the write named another.
export type Refused = {
  error: string
  protocol: number
  reason?: Reason
  rev?: number
}
