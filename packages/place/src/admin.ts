// What a person uses of a place, and what an admin of it sees and does.

import { fromBase64Url, toBase64Url, utf8 } from './bytes.ts'
import {
  isRecord,
  PlaceLies,
  refusal,
  signerFor,
  unlessRefused,
} from './client.ts'
import {
  TRIED_BY,
  type FeaturesSet,
  type Invited,
  type People,
  type Person,
  type Room,
  type ScoreRoom,
  type TriedBy,
} from './contract.ts'
import type { Identity } from './identity.ts'
import { inviteHash, inviteOf, newInvite } from './invite.ts'
import { seal, SealError, unseal } from './sealing.ts'

function isScoreRoom(value: unknown): value is ScoreRoom {
  return (
    isRecord(value) &&
    typeof value.used === 'number' &&
    typeof value.limit === 'number' &&
    typeof value.count === 'number' &&
    typeof value.most === 'number'
  )
}

function isRoom(value: unknown): value is Room {
  return (
    isRecord(value) &&
    typeof value.used === 'number' &&
    typeof value.limit === 'number' &&
    isScoreRoom(value.scores) &&
    typeof value.hasFiles === 'boolean' &&
    typeof value.isAdmin === 'boolean'
  )
}

// What a person uses of the place at `address`, or nothing for a place from
// before it said so.
export async function roomAt(
  address: string,
  identity: Identity,
): Promise<Room | undefined> {
  const signed = signerFor(address, identity)
  return signed({ method: 'GET', path: '/v1/room' }, async (response) => {
    if (response.status === 404) return undefined
    if (!response.ok) throw await refusal(response)
    const said: unknown = await response.json().catch(() => undefined)
    if (!isRoom(said)) throw new PlaceLies('Not what a person uses')
    return said
  })
}

const isAbsentOr = (type: 'string' | 'number', value: unknown) =>
  value === undefined || typeof value === type

function isPerson(value: unknown): value is Person {
  return (
    isRecord(value) &&
    typeof value.key === 'string' &&
    typeof value.joined === 'number' &&
    isAbsentOr('number', value.seen) &&
    typeof value.scores === 'number' &&
    typeof value.used === 'number' &&
    typeof value.limit === 'number' &&
    isScoreRoom(value.scoreRoom) &&
    typeof value.isBlocked === 'boolean' &&
    typeof value.isAdmin === 'boolean' &&
    isAbsentOr('string', value.invite) &&
    isAbsentOr('string', value.name) &&
    isAbsentOr('string', value.given)
  )
}

function isInvited(value: unknown): value is Invited {
  return (
    isRecord(value) &&
    typeof value.hash === 'string' &&
    typeof value.made === 'number' &&
    isAbsentOr('string', value.name)
  )
}

function isPeople(value: unknown): value is People {
  return (
    isRecord(value) &&
    typeof value.used === 'number' &&
    isAbsentOr('number', value.limit) &&
    Array.isArray(value.people) &&
    value.people.every(isPerson) &&
    Array.isArray(value.invites) &&
    value.invites.every(isInvited)
  )
}

function isFeaturesSet(value: unknown): value is FeaturesSet {
  return (
    isRecord(value) &&
    Object.values(value).every((said) => TRIED_BY.some((one) => one === said))
  )
}

// The names of an admin's list are what the admin typed, opened here: each
// person's is the one they were given last.
export type Admin = {
  people(): Promise<People>
  // Sets the bytes an account may use.
  setLimit(key: string, limit: number): Promise<void>
  setBlocked(key: string, isBlocked: boolean): Promise<void>
  // Names an account. With no name it has that of its invite code again.
  setName(key: string, name: string): Promise<void>
  // Makes a code that lets one new person in, for whoever is named, if
  // anyone is, and resolves with it as it is given to them, and with its hash.
  // The place is told the hash alone, so the code can't be shown again.
  makeInvite(name: string): Promise<{ code: string; hash: string }>
  // Takes back a code that nobody has used, by its hash.
  cancelInvite(hash: string): Promise<void>
  // Whom each feature the app is trying is on for, of those that were set.
  features(): Promise<FeaturesSet>
  setFeature(name: string, triedBy: TriedBy): Promise<void>
}

// What an admin's name is sealed as: that of a code, by the code's hash, or
// that of an account, by its key.
const nameOf = (of: string) => ({ id: of, rev: 1, kind: 'name' }) as const

// The place at `address` as an admin of it, which it refuses anyone else.
export function adminOf(address: string, identity: Identity): Admin {
  const signed = signerFor(address, identity)
  const nothing = unlessRefused(async () => undefined)

  // A name as it was typed, or none where another admin sealed it, whose key
  // alone opens it.
  async function opened(
    of: string | undefined,
    sealed: string | undefined,
  ): Promise<{ name?: string }> {
    if (of === undefined || sealed === undefined) return {}
    try {
      const bytes = fromBase64Url(sealed)
      return { name: await unseal(identity.sealing, nameOf(of), bytes) }
    } catch (error) {
      if (error instanceof SealError) return {}
      throw error
    }
  }

  const change = (key: string, changed: unknown) =>
    signed(
      {
        method: 'PUT',
        path: `/v1/people/${key}`,
        body: utf8(JSON.stringify(changed)),
      },
      nothing,
    )

  return {
    async people() {
      const said = await signed(
        { method: 'GET', path: '/v1/people' },
        unlessRefused(async (response) => {
          const list: unknown = await response.json().catch(() => undefined)
          if (!isPeople(list)) throw new PlaceLies('Not a list of people')
          return list
        }),
      )
      return {
        ...said,
        people: await Promise.all(
          said.people.map(async ({ name, given, ...person }) => ({
            ...person,
            ...(await opened(person.invite, name)),
            ...(await opened(person.key, given)),
          })),
        ),
        invites: await Promise.all(
          said.invites.map(async ({ name, ...invite }) => ({
            ...invite,
            ...(await opened(invite.hash, name)),
          })),
        ),
      }
    },
    setLimit: (key, limit) => change(key, { limit }),
    setBlocked: (key, isBlocked) => change(key, { isBlocked }),
    async setName(key, name) {
      const sealed = name
        ? await seal(identity.sealing, nameOf(key), name)
        : new Uint8Array()
      await change(key, { name: toBase64Url(sealed) })
    },
    async makeInvite(name) {
      const code = newInvite()
      const hash = await inviteHash(inviteOf(code))
      const body = name
        ? await seal(identity.sealing, nameOf(hash), name)
        : new Uint8Array()
      await signed(
        { method: 'PUT', path: `/v1/invites/${hash}`, body },
        nothing,
      )
      return { code, hash }
    },
    cancelInvite: (hash) =>
      signed({ method: 'DELETE', path: `/v1/invites/${hash}` }, nothing),
    features: () =>
      signed(
        { method: 'GET', path: '/v1/features' },
        unlessRefused(async (response) => {
          const set: unknown = await response.json().catch(() => undefined)
          if (!isFeaturesSet(set)) throw new PlaceLies('Not a list of features')
          return set
        }),
      ),
    setFeature: (name, triedBy) =>
      signed(
        { method: 'PUT', path: `/v1/features/${name}`, body: utf8(triedBy) },
        nothing,
      ),
  }
}
