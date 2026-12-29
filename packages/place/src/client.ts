// The app's side of the protocol: what it asks a place, and what it makes
// of the answers.

import {
  PROTOCOL,
  type Change,
  type Changes,
  type Description,
  type Reason,
} from './contract.ts'
import type { Identity } from './identity.ts'
import { authorization, conditionOf } from './signing.ts'

// Why a place did not do what was asked: it was not reached, or it answered
// no. `status` is its answer's, for a refusal, and `reason` what it gave.
export class PlaceError extends Error {
  readonly status: number | undefined
  readonly reason: Reason | undefined
  constructor(message: string, status?: number, reason?: Reason) {
    super(message)
    this.status = status
    this.reason = reason
  }
}

// Thrown for a place that speaks another version of the protocol: a later
// one, which a newer Gakufu speaks, or an earlier.
export class OtherProtocol extends Error {
  readonly isLater: boolean
  constructor(protocol: number) {
    super('The place speaks another version of the protocol')
    this.isLater = protocol > PROTOCOL
  }
}

// Thrown when a place answers what no place keeping to the protocol would:
// what the person never sealed, an earlier revision for the latest, or what
// is not an answer at all.
export class PlaceLies extends Error {}

// Thrown by a write that named a revision the score is no longer at.
export class MovedOn extends Error {}

// Thrown for an address that can't be a place's. Its message is for the
// person who typed it.
export class AddressError extends Error {}

// What a place holds of one score: the sealed score, or the sealed word
// that it was deleted.
export type Held = {
  rev: number
  isDeleted: boolean
  body: Uint8Array<ArrayBuffer>
}

// A person's library at a place.
export type Place = {
  // What changed after change number `since`, oldest first.
  changes(since: number): Promise<Changes>
  // What the place holds of a score: the latest, or revision `rev` where
  // the place still has what the score held then.
  read(id: string, rev?: number): Promise<Held | undefined>
  // Stores a score, or the word that it was deleted, in the place of
  // revision `replaces`, or as a new score where there is none.
  write(
    id: string,
    body: Uint8Array<ArrayBuffer>,
    replaces: number | undefined,
    isDeleted: boolean,
  ): Promise<void>
}

// The address a place is kept and asked by, from what was typed: HTTPS,
// unless it is this computer itself, and with no path of its own.
export function placeAddress(typed: string): string {
  const text = typed.trim()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    throw new AddressError('Not an address.')
  }
  const isHere = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !isHere) {
    throw new AddressError('A place needs HTTPS.')
  }
  return url.origin
}

// How long a place has to answer, in milliseconds. One that takes longer
// counts as not reached, so that syncing is tried again and never hangs.
const ANSWER_WITHIN = 30_000

// Asks a place and reads its answer with `read`. The place alone is asked:
// an answer that sends the app on to another address is not followed.
// `stopped` ends the asking, with its own reason, for whoever no longer
// wants the answer.
async function ask<T>(
  address: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
  stopped?: AbortSignal,
): Promise<T> {
  const limit = AbortSignal.timeout(ANSWER_WITHIN)
  let response: Response
  try {
    stopped?.throwIfAborted()
    response = await fetch(address, {
      ...init,
      redirect: 'error',
      signal: stopped ? AbortSignal.any([limit, stopped]) : limit,
    })
    // Read here, since the answer's body may stop arriving as well.
    return await read(response)
  } catch (error) {
    if (stopped?.aborted) throw stopped.reason
    if (error instanceof DOMException || error instanceof TypeError) {
      throw new PlaceError('The place was not reached')
    }
    throw error
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function reasonOf(value: unknown): Reason | undefined {
  return value === 'clock' || value === 'noNewKeys' || value === 'blocked'
    ? value
    : undefined
}

// A refusal as an error to throw, from an answer that is not a yes.
async function refusal(response: Response): Promise<Error> {
  const refused: unknown = await response.json().catch(() => undefined)
  const said = isRecord(refused) ? refused : {}
  if (typeof said.protocol === 'number' && said.protocol !== PROTOCOL) {
    return new OtherProtocol(said.protocol)
  }
  return new PlaceError(
    typeof said.error === 'string' ? said.error : String(response.status),
    response.status,
    reasonOf(said.reason),
  )
}

// Reads an answer with `read` when it is a yes, and throws the refusal
// when it is not.
function unlessRefused<T>(
  read: (response: Response) => Promise<T>,
): (response: Response) => Promise<T> {
  return async (response) => {
    if (!response.ok) throw await refusal(response)
    return read(response)
  }
}

async function bytesOf(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await response.arrayBuffer())
}

// What an answer describes, when it is a place's description. `status` is
// the answer's, for the error when it is not.
function descriptionOf(value: unknown, status: number): Description {
  if (!isRecord(value) || typeof value.protocol !== 'number') {
    throw new PlaceError('Not a place', status)
  }
  if (value.protocol !== PROTOCOL) throw new OtherProtocol(value.protocol)
  const { address, store, name, publishing, limits, contact } = value
  if (
    typeof address !== 'string' ||
    typeof store !== 'string' ||
    typeof name !== 'string' ||
    !isRecord(limits) ||
    typeof limits.scores !== 'number' ||
    typeof limits.scoreBytes !== 'number' ||
    typeof limits.bytes !== 'number'
  ) {
    throw new PlaceError('Not a place', status)
  }
  return {
    protocol: value.protocol,
    address,
    store,
    name,
    publishing:
      publishing === 'open' || publishing === 'invited' ? publishing : 'off',
    limits: {
      scores: limits.scores,
      scoreBytes: limits.scoreBytes,
      bytes: limits.bytes,
    },
    contact: typeof contact === 'string' ? contact : '',
  }
}

// What a place says of itself. It throws for an address that answers as
// anything but a place, for a place that speaks another version of the
// protocol, and for one that takes itself to be at another address, where
// nothing signed for the address asked would be taken.
export async function describePlace(address: string): Promise<Description> {
  const description = await ask(
    `${address}/v1/place`,
    {},
    unlessRefused(async (response) =>
      descriptionOf(
        await response.json().catch(() => undefined),
        response.status,
      ),
    ),
  )
  if (description.address !== address) {
    throw new AddressError('This place is at another address.')
  }
  return description
}

const KEYS = '/v1/keys/'

// The wrapped secret a place holds under a passkey's name, if it has one.
// Anyone may ask: it opens only with the passkey.
export async function readWrapped(
  address: string,
  name: string,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  return ask(`${address}${KEYS}${name}`, {}, async (response) =>
    response.status === 404 ? undefined : unlessRefused(bytesOf)(response),
  )
}

function revOf(response: Response): number {
  const rev = Number(response.headers.get('ETag')?.replaceAll('"', ''))
  if (!Number.isInteger(rev) || rev < 1) {
    throw new PlaceLies('The place gave no revision')
  }
  return rev
}

function changeOf(value: unknown): Change {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.rev !== 'number' ||
    typeof value.seq !== 'number' ||
    typeof value.deleted !== 'boolean'
  ) {
    throw new PlaceLies('Not a change')
  }
  const { id, rev, seq, deleted } = value
  return { id, rev, seq, deleted }
}

function changesOf(value: unknown): Changes {
  if (
    !isRecord(value) ||
    typeof value.seq !== 'number' ||
    typeof value.store !== 'string' ||
    typeof value.known !== 'boolean' ||
    !Array.isArray(value.changes)
  ) {
    throw new PlaceLies('Not a list of changes')
  }
  const { seq, store, known } = value
  return { seq, store, known, changes: value.changes.map(changeOf) }
}

// A person's own part of a place, every request signed as them for the
// place at `address`. `stopped` ends what is being asked, and lets nothing
// more be.
export function placeOf(
  address: string,
  identity: Identity,
  stopped?: AbortSignal,
): Place & {
  // Makes the person known to the place, which their first write does too.
  makeKnown(): Promise<void>
  keepWrapped(name: string, wrapped: Uint8Array<ArrayBuffer>): Promise<void>
} {
  async function signed<T>(
    request: {
      method: string
      path: string
      body?: Uint8Array<ArrayBuffer>
      headers?: Record<string, string>
    },
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const { method, path, body = new Uint8Array(), headers = {} } = request
    const url = new URL(address + path)
    const seconds = Math.floor(Date.now() / 1000)
    const asked = {
      address,
      method,
      path: url.pathname + url.search,
      condition: conditionOf(new Headers(headers)),
      body,
    }
    return ask(
      url.href,
      {
        method,
        headers: {
          ...headers,
          Authorization: await authorization(identity, asked, seconds),
        },
        body: method === 'GET' ? undefined : body,
      },
      read,
      stopped,
    )
  }

  const scoreAt = (id: string) => `/v1/library/${encodeURIComponent(id)}`

  return {
    changes: (since) =>
      signed(
        { method: 'GET', path: `/v1/library?since=${since}` },
        unlessRefused(async (response) =>
          changesOf(await response.json().catch(() => undefined)),
        ),
      ),

    read: (id, rev) =>
      signed(
        {
          method: 'GET',
          path: rev === undefined ? scoreAt(id) : `${scoreAt(id)}?rev=${rev}`,
        },
        async (response) => {
          if (response.status === 404) return undefined
          // A deleted score is gone, and its answer holds the word that it was.
          if (!response.ok && response.status !== 410) {
            throw await refusal(response)
          }
          return {
            rev: revOf(response),
            isDeleted: response.status === 410,
            body: await bytesOf(response),
          }
        },
      ),

    makeKnown: () =>
      signed(
        { method: 'PUT', path: '/v1/library' },
        unlessRefused(async () => undefined),
      ),

    write: (id, body, replaces, isDeleted) =>
      signed(
        {
          method: isDeleted ? 'DELETE' : 'PUT',
          path: scoreAt(id),
          body,
          headers:
            replaces === undefined
              ? { 'If-None-Match': '*' }
              : { 'If-Match': `"${replaces}"` },
        },
        async (response) => {
          if (response.status === 412) throw new MovedOn()
          if (!response.ok) throw await refusal(response)
        },
      ),

    keepWrapped: (name, wrapped) =>
      signed(
        { method: 'PUT', path: `${KEYS}${name}`, body: wrapped },
        unlessRefused(async () => undefined),
      ),
  }
}
