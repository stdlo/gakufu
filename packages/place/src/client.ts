// The app's side of the protocol: what it asks a place, and what it makes
// of the answers.

import {
  PROTOCOL,
  type Change,
  type Changes,
  type Description,
  type Refused,
} from './contract.ts'
import type { Identity } from './identity.ts'
import { authorization } from './signing.ts'

// Why a place did not do what was asked: it was not reached, or it answered
// no. `status` is its answer's, for a refusal.
export class PlaceError extends Error {
  readonly status: number | undefined
  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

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
  read(id: string): Promise<Held | undefined>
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

async function ask(address: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(address, init)
  } catch {
    throw new PlaceError('The place was not reached')
  }
}

async function refusal(response: Response): Promise<PlaceError> {
  const { error }: Partial<Refused> = await response.json().catch(() => ({}))
  return new PlaceError(String(error ?? response.status), response.status)
}

function isDescription(value: unknown): value is Description {
  if (typeof value !== 'object' || value === null) return false
  const { protocol, name, limits } = value as Partial<Description>
  return (
    protocol === PROTOCOL &&
    typeof name === 'string' &&
    typeof limits?.scores === 'number' &&
    typeof limits.scoreBytes === 'number' &&
    typeof limits.bytes === 'number'
  )
}

// What a place says of itself. It throws for an address that answers as
// anything but a place.
export async function describePlace(address: string): Promise<Description> {
  const response = await ask(`${address}/v1/place`, {})
  if (!response.ok) throw await refusal(response)
  const description: unknown = await response.json().catch(() => undefined)
  if (!isDescription(description)) {
    throw new PlaceError('Not a place', response.status)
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
  const response = await ask(`${address}${KEYS}${name}`, {})
  if (response.status === 404) return undefined
  if (!response.ok) throw await refusal(response)
  return new Uint8Array(await response.arrayBuffer())
}

function revOf(response: Response): number {
  return Number(response.headers.get('ETag')?.replaceAll('"', ''))
}

// A person's own part of a place, every request signed as them.
export function placeOf(
  address: string,
  identity: Identity,
): Place & {
  keepWrapped(name: string, wrapped: Uint8Array<ArrayBuffer>): Promise<void>
} {
  async function signed(
    method: string,
    path: string,
    body = new Uint8Array(),
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const url = new URL(address + path)
    const seconds = Math.floor(Date.now() / 1000)
    return ask(url.href, {
      method,
      headers: {
        ...headers,
        Authorization: await authorization(
          identity,
          method,
          url.pathname + url.search,
          body,
          seconds,
        ),
      },
      body: method === 'GET' ? undefined : body,
    })
  }

  const scoreAt = (id: string) => `/v1/library/${encodeURIComponent(id)}`

  return {
    async changes(since) {
      const response = await signed('GET', `/v1/library?since=${since}`)
      if (!response.ok) throw await refusal(response)
      const listed: Changes = await response.json()
      return {
        seq: Number(listed.seq),
        changes: listed.changes.map(({ id, rev, seq, deleted }): Change => ({
          id: String(id),
          rev: Number(rev),
          seq: Number(seq),
          deleted: Boolean(deleted),
        })),
      }
    },

    async read(id) {
      const response = await signed('GET', scoreAt(id))
      if (response.status === 404) return undefined
      // A deleted score is gone, and its answer holds the word that it was.
      if (!response.ok && response.status !== 410) throw await refusal(response)
      return {
        rev: revOf(response),
        isDeleted: response.status === 410,
        body: new Uint8Array(await response.arrayBuffer()),
      }
    },

    async write(id, body, replaces, isDeleted) {
      const response = await signed(
        isDeleted ? 'DELETE' : 'PUT',
        scoreAt(id),
        body,
        replaces === undefined
          ? { 'If-None-Match': '*' }
          : { 'If-Match': `"${replaces}"` },
      )
      if (response.status === 412) throw new MovedOn()
      if (!response.ok) throw await refusal(response)
    },

    async keepWrapped(name, wrapped) {
      const response = await signed('PUT', `${KEYS}${name}`, wrapped)
      if (!response.ok) throw await refusal(response)
    },
  }
}
