// The features the app is trying, and whom each is on for. An admin sets it,
// and each person's devices are told with the changes to their library, so that
// it takes no request of its own.

import {
  TRIED_BY,
  type FeaturesOn,
  type FeaturesSet,
  type TriedBy,
} from '@gakufu/place/protocol'
import { bytes, json, Refusal } from './answers.ts'
import type { Database } from './database.ts'

function triedByIn(body: Uint8Array<ArrayBuffer>): TriedBy {
  const text = new TextDecoder().decode(body)
  const triedBy = TRIED_BY.find((one) => one === text)
  if (!triedBy) throw new Refusal(400, 'Not whom a feature is on for')
  return triedBy
}

export function featuresIn(database: Database) {
  // Which features are on for a key, of those that an admin has set.
  async function onFor(key: string): Promise<FeaturesOn> {
    const rows = await database.all(
      `SELECT name,
              tried_by = 'everyone' OR (tried_by = 'me' AND set_by = ?) AS is_on
       FROM features ORDER BY name`,
      key,
    )
    return Object.fromEntries(
      rows.map(({ name, is_on }) => [String(name), is_on === 1]),
    )
  }

  // What is set, as the admin who asks has it: what another admin alone tries
  // is on for nobody they know of.
  async function list(admin: string): Promise<Response> {
    const rows = await database.all(
      `SELECT name, tried_by = 'me' AND set_by <> ? AS is_others, tried_by
       FROM features ORDER BY name`,
      admin,
    )
    const features: FeaturesSet = Object.fromEntries(
      rows.map(({ name, is_others, tried_by }) => [
        String(name),
        TRIED_BY.find((one) => one === tried_by && is_others !== 1) ?? 'nobody',
      ]),
    )
    return json(features)
  }

  async function set(
    admin: string,
    name: string,
    body: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
      throw new Refusal(400, 'Not the name of a feature')
    }
    await database.run(
      `INSERT INTO features (name, tried_by, set_by) VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE
       SET tried_by = excluded.tried_by, set_by = excluded.set_by`,
      name,
      triedByIn(body),
      admin,
    )
    return bytes(new Uint8Array())
  }

  return { onFor, list, set }
}
