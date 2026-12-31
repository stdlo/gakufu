// What a person's device leaves at a place for a new device of theirs: their
// secret, sealed with a key that the place never has.

import { HANDOVER_LASTS, type HandoverStanding } from '@gakufu/place/protocol'
import { bytes, bytesOf, json, Refusal } from './answers.ts'
import type { Database } from './database.ts'

// The most bytes of a person's secret, sealed for a new device of theirs,
// which is 60.
const MOST_HANDOVER_BYTES = 128

function noHandover(): Refusal {
  return new Refusal(404, 'Nothing is left here under this name', {
    reason: 'noHandover',
  })
}

// How long it is still known that one was taken after its time is up, in
// seconds: whoever left it asks every few, and may ask for the last time then.
const TAKEN_KNOWN_FOR = 60

// The handovers of one place, by its clock, `now`, in seconds.
export function handoversIn(database: Database, now: () => number) {
  // What nobody took in time is not kept, whoever left it.
  async function dropOld(): Promise<void> {
    await database.run(
      `DELETE FROM handovers
       WHERE until <= ? AND (sealed IS NOT NULL OR until <= ?)`,
      now(),
      now() - TAKEN_KNOWN_FOR,
    )
  }

  // Leaves a key's sealed secret under a name for a new device to take, in
  // the place of what the key left before, so that a key has one at most.
  async function leave(
    key: string,
    name: string,
    sealed: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    if (sealed.length > MOST_HANDOVER_BYTES) {
      throw new Refusal(413, 'Too large for a sealed secret')
    }
    await database.run(
      `INSERT INTO handovers (owner, name, sealed, until) VALUES (?, ?, ?, ?)
       ON CONFLICT (owner) DO UPDATE
       SET name = excluded.name, sealed = excluded.sealed,
           until = excluded.until`,
      key,
      name,
      sealed,
      now() + HANDOVER_LASTS,
    )
  }

  // Gives out what was left under a name, once. Nobody signs for it, since a
  // new device is nobody yet: knowing the name is what lets it.
  async function take(name: string): Promise<Response> {
    const [left] = await database.all(
      'SELECT sealed FROM handovers WHERE name = ? AND sealed IS NOT NULL',
      name,
    )
    if (!left) throw noHandover()
    // Of two devices that ask at once, this one statement gives it to one.
    const taken = await database.run(
      `UPDATE handovers SET sealed = NULL
       WHERE name = ? AND sealed IS NOT NULL`,
      name,
    )
    if (taken === 0) throw noHandover()
    return bytes(bytesOf(left.sealed))
  }

  // Takes back what a key left under a name and nobody took.
  async function takeBack(key: string, name: string): Promise<void> {
    await database.run(
      `DELETE FROM handovers
       WHERE owner = ? AND name = ? AND sealed IS NOT NULL`,
      key,
      name,
    )
  }

  async function standing(key: string, name: string): Promise<Response> {
    const [left] = await database.all(
      `SELECT sealed IS NULL AS taken FROM handovers
       WHERE owner = ? AND name = ?`,
      key,
      name,
    )
    if (!left) throw noHandover()
    const stands: HandoverStanding = { taken: left.taken === 1 }
    return json(stands)
  }

  return { dropOld, leave, take, takeBack, standing }
}
