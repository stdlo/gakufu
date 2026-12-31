// What an admin of a place sees and does: who is in, how much each uses, and
// the invite codes. An admin is told of scores and files only how many bytes
// they are: they are sealed, and no request here gives them out.

import {
  fromBase64Url,
  BESIDE_KINDS,
  SIGNED_FOR,
  toBase64Url,
  type Invited,
  type People,
  type Person,
  type ScoreRoom,
} from '@gakufu/place/protocol'
import { bytes, bytesOf, json, Refusal } from './answers.ts'
import type { Database, Row } from './database.ts'
import type { Limits } from './settings.ts'

// The most invite codes that wait to be used at one time.
const MOST_INVITES = 100
// The most bytes of the sealed name of an account or a code.
const MOST_NAME_BYTES = 512

type Bytes = Uint8Array<ArrayBuffer>

// Whether a row of `library` is a score, and nothing that syncs beside one.
const IS_SCORE = BESIDE_KINDS.map((kind) => `id NOT GLOB '${kind}.*'`).join(
  ' AND ',
)

// What an account uses for its scores and what syncs beside them, by its row of
// `owners` with the `entries` it has.
export function scoreRoomOf(owner: Row, limits: Limits): ScoreRoom {
  return {
    used: Number(owner.score_bytes),
    limit: limits.bytes,
    count: Number(owner.entries),
    most: limits.scores,
  }
}

// How many rows of `library` that are not deleted an owner has.
export const ENTRIES = `(
  SELECT COUNT(*) FROM library WHERE owner = owners.key AND deleted = 0)`

function sealedName(name: unknown): { name?: string } {
  return name === null ? {} : { name: toBase64Url(bytesOf(name)) }
}

function bytesIn(text: string): Bytes {
  try {
    return fromBase64Url(text)
  } catch {
    throw new Refusal(400, 'Not a sealed name')
  }
}

// What a request asks to be changed of an account: the bytes it may use,
// whether it is blocked, or its sealed name, which is empty for none.
type Changed = { limit: number } | { isBlocked: boolean } | { name: Bytes }

function changedIn(body: Bytes, most: number): Changed {
  let asked: unknown
  try {
    asked = JSON.parse(new TextDecoder().decode(body))
  } catch {
    asked = undefined
  }
  if (typeof asked === 'object' && asked !== null) {
    if ('isBlocked' in asked && typeof asked.isBlocked === 'boolean') {
      return { isBlocked: asked.isBlocked }
    }
    if ('name' in asked && typeof asked.name === 'string') {
      const name = bytesIn(asked.name)
      if (name.length > MOST_NAME_BYTES) {
        throw new Refusal(413, 'Too long a name')
      }
      return { name }
    }
    if ('limit' in asked && typeof asked.limit === 'number') {
      const { limit } = asked
      if (Number.isInteger(limit) && limit >= 0 && limit <= most) {
        return { limit }
      }
    }
  }
  throw new Refusal(400, 'Not a change to an account')
}

// The people of one place, by its clock, `now`, in seconds. Whoever calls
// these has asked `refuseOthers` first.
export function peopleIn(
  database: Database,
  hasFiles: boolean,
  limits: Limits,
  now: () => number,
) {
  // Refuses whoever is no admin, in the same words whether the place knows
  // them or not.
  async function refuseOthers(key: string): Promise<void> {
    const admins = await database.all(
      'SELECT key FROM owners WHERE key = ? AND is_admin = 1',
      key,
    )
    if (admins.length === 0) throw new Refusal(403, 'Only for an admin')
  }

  // Takes a change once, by its signature, which is good for `SIGNED_FOR`
  // either side of the clock: seen by somebody on its way and sent again, it
  // would undo what an admin did since.
  async function takeOnce(signature: string): Promise<void> {
    await database.run('DELETE FROM changes_asked WHERE until < ?', now())
    const taken = await database.run(
      `INSERT INTO changes_asked (signature, until) VALUES (?, ?)
       ON CONFLICT DO NOTHING`,
      signature,
      now() + 2 * SIGNED_FOR,
    )
    if (taken === 0) throw new Refusal(409, 'This change was taken before')
  }

  async function list(): Promise<Response> {
    const owners = await database.all(
      `SELECT key, first_seen, seen, blocked, is_admin, room, name,
              score_bytes, score_bytes + file_bytes AS used,
              ${ENTRIES} AS entries,
              (SELECT COUNT(*) FROM library
               WHERE owner = owners.key AND deleted = 0
                 AND ${IS_SCORE}) AS scores
       FROM owners ORDER BY first_seen, key`,
    )
    const invites = await database.all(
      'SELECT hash, made, used_by, name FROM invites ORDER BY made, hash',
    )
    const usedBy = new Map(invites.map((one) => [one.used_by, one]))
    const personOf = (owner: Row): Person => {
      const invite = usedBy.get(owner.key)
      return {
        key: String(owner.key),
        joined: Number(owner.first_seen),
        ...(owner.seen !== null && { seen: Number(owner.seen) }),
        scores: Number(owner.scores),
        used: Number(owner.used),
        limit: hasFiles ? Number(owner.room ?? limits.person) : limits.bytes,
        scoreRoom: scoreRoomOf(owner, limits),
        isBlocked: owner.blocked === 1,
        isAdmin: owner.is_admin === 1,
        ...(invite && {
          invite: String(invite.hash),
          ...sealedName(invite.name),
        }),
        ...(owner.name !== null && { given: toBase64Url(bytesOf(owner.name)) }),
      }
    }
    const invitedOf = (invite: Row): Invited => ({
      hash: String(invite.hash),
      made: Number(invite.made),
      ...sealedName(invite.name),
    })
    const people = owners.map(personOf)
    const said: People = {
      used: people.reduce((sum, { used }) => sum + used, 0),
      ...(hasFiles && { limit: limits.everyone }),
      people,
      invites: invites.filter((one) => one.used_by === null).map(invitedOf),
    }
    return json(said)
  }

  // Changes one account, as `admin`.
  async function change(
    admin: string,
    key: string,
    body: Bytes,
  ): Promise<Response> {
    const asked = changedIn(body, limits.everyone)
    let changed: number
    if ('limit' in asked) {
      changed = await database.run(
        'UPDATE owners SET room = ? WHERE key = ?',
        asked.limit,
        key,
      )
    } else if ('name' in asked) {
      changed = await database.run(
        'UPDATE owners SET name = ? WHERE key = ?',
        asked.name.length > 0 ? asked.name : null,
        key,
      )
    } else {
      if (asked.isBlocked && key === admin) {
        throw new Refusal(409, 'An admin can’t block their own key')
      }
      changed = await database.run(
        'UPDATE owners SET blocked = ? WHERE key = ?',
        asked.isBlocked ? 1 : 0,
        key,
      )
    }
    if (changed === 0) throw new Refusal(404, 'No such key here')
    return bytes(new Uint8Array())
  }

  // Takes the hash of a code an admin has made, which is all that the place
  // is told of it, with the sealed name of whom it is for.
  async function invite(hash: string, name: Bytes): Promise<Response> {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Refusal(400, 'Not a hash')
    if (name.length > MOST_NAME_BYTES) throw new Refusal(413, 'Too long a name')
    const made = await database.run(
      `INSERT INTO invites (hash, made, name)
       SELECT ?, ?, ? WHERE (
         SELECT COUNT(*) FROM invites WHERE used_by IS NULL) < ${MOST_INVITES}
       ON CONFLICT DO NOTHING`,
      hash,
      now(),
      name.length > 0 ? name : null,
    )
    if (made === 0) throw new Refusal(409, 'Too many codes wait to be used')
    return bytes(new Uint8Array())
  }

  // Takes back a code that nobody has used. One that let someone in stands
  // for who they are, and stays.
  async function cancel(hash: string): Promise<Response> {
    await database.run(
      'DELETE FROM invites WHERE hash = ? AND used_by IS NULL',
      hash,
    )
    const used = await database.all(
      'SELECT hash FROM invites WHERE hash = ?',
      hash,
    )
    if (used.length > 0) {
      throw new Refusal(409, 'This invite code was used', {
        reason: 'usedInvite',
      })
    }
    return bytes(new Uint8Array())
  }

  return { refuseOthers, takeOnce, list, change, invite, cancel }
}
