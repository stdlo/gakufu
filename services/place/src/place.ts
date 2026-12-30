// A Gakufu place: where a person's sealed scores are kept beyond their
// browser. One handler over any SQLite, written against what Node and a
// Cloudflare Worker share (requests, responses, Web Crypto), so the same
// code is the Node program and the Worker.
//
// A place knows a person only as the key that signs their requests, and
// holds only what it cannot read. Every write is signed, and names the
// revision it replaces, so of two devices writing at once one is refused.

import {
  conditionOf,
  MOST_CHANGES,
  PROTOCOL,
  signerOf,
  type Changes,
  type Description,
  type Refused,
} from '@gakufu/place/protocol'
import type { Database, Value } from './database.ts'
import type { Settings } from './settings.ts'

// How many earlier revisions of a score are kept.
const KEPT_VERSIONS = 10
// How many passkeys one key may keep its secret wrapped by, and the most
// bytes of one: a wrapped secret is 60.
const MOST_PASSKEYS = 20
const MOST_WRAPPED_BYTES = 128
const LONGEST_ID = 128
// The most bytes of the sealed word that a score was deleted, which is
// about 30. That word is kept for good, so it is held to its size.
const MOST_DELETED_BYTES = 128
// How many scores a key may have, the deleted ones counted, for each score
// it may have that is not: a deleted score's entry is kept for good too.
const ENTRIES_A_SCORE = 2

// Any page may ask: nothing here is allowed by a cookie, only by a
// signature, which a page of another site cannot make.
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, If-Match, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
}

// An answer of no, with why.
class Refusal extends Error {
  readonly status: number
  readonly more: Pick<Refused, 'reason' | 'rev'>
  constructor(
    status: number,
    why: string,
    more: Pick<Refused, 'reason' | 'rev'> = {},
  ) {
    super(why)
    this.status = status
    this.more = more
  }
}

// The answer that refuses a request, which a page of any site can read.
export function refused(
  status: number,
  why: string,
  more: Pick<Refused, 'reason' | 'rev'> = {},
): Response {
  const body: Refused = { error: why, protocol: PROTOCOL, ...more }
  return json(body, status)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
  })
}

function bytes(
  body: Uint8Array<ArrayBuffer>,
  rev?: number,
  status = 200,
): Response {
  return new Response(body, {
    status,
    headers: {
      ...HEADERS,
      'Content-Type': 'application/octet-stream',
      ...(rev !== undefined && { ETag: `"${rev}"` }),
    },
  })
}

// A BLOB as bytes, as whichever SQLite read it: Node's gives bytes, and
// D1 a list of numbers.
function bytesOf(blob: unknown): Uint8Array<ArrayBuffer> {
  if (blob instanceof Uint8Array) return new Uint8Array(blob)
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob)
  if (Array.isArray(blob)) return Uint8Array.from(blob)
  throw new Error('A stored body is not bytes')
}

// The name in an address, as it was before it was written there.
function nameOf(written: string): string {
  try {
    return decodeURIComponent(written)
  } catch {
    throw new Refusal(400, 'Not a name')
  }
}

// The revision a write's condition names: `"3"` is 3.
function revOf(header: string | null): number {
  const rev = Number(header?.replaceAll('"', ''))
  if (!Number.isInteger(rev) || rev < 1) {
    throw new Refusal(428, 'A write names the revision it replaces')
  }
  return rev
}

export function createPlace(
  database: Database,
  settings: Settings,
): (request: Request) => Promise<Response> {
  const { limits } = settings
  const now = () => Math.floor(Date.now() / 1000)

  async function count(sql: string, ...values: Value[]): Promise<number> {
    const [row] = await database.all(sql, ...values)
    return Number(row?.count ?? 0)
  }

  // The key that signed a request, which is who asks. The request is
  // checked as it arrived, and as made to this place's own address.
  async function signer(
    request: Request,
    url: URL,
    body: Uint8Array<ArrayBuffer>,
  ): Promise<string> {
    const signed = await signerOf(
      request.headers.get('Authorization'),
      {
        address: settings.address ?? url.origin,
        method: request.method,
        path: url.pathname + url.search,
        condition: conditionOf(request.headers),
        body,
      },
      now(),
    )
    if ('refused' in signed) {
      throw new Refusal(
        401,
        'Not signed for this request, here and now',
        signed.refused === 'clock' ? { reason: 'clock' } : {},
      )
    }
    const { key } = signed
    const blocked = await count(
      'SELECT blocked AS count FROM owners WHERE key = ?',
      key,
    )
    if (blocked) {
      throw new Refusal(403, 'This key is blocked here', { reason: 'blocked' })
    }
    return key
  }

  // The id the store made for itself when it was made.
  async function store(): Promise<string> {
    const [row] = await database.all('SELECT id FROM store')
    return String(row?.id)
  }

  async function isKnown(key: string): Promise<boolean> {
    const known = await count(
      'SELECT COUNT(*) AS count FROM owners WHERE key = ?',
      key,
    )
    return known > 0
  }

  // Makes a key known, as its first write does too, while there is room
  // for another.
  async function admit(key: string): Promise<void> {
    if (await isKnown(key)) return
    const keys = await count('SELECT COUNT(*) AS count FROM owners')
    if (keys >= settings.mostKeys) {
      throw new Refusal(403, 'This place takes no more keys', {
        reason: 'noNewKeys',
      })
    }
    await database.run(
      'INSERT OR IGNORE INTO owners (key, first_seen) VALUES (?, ?)',
      key,
      now(),
    )
  }

  async function changes(key: string, url: URL): Promise<Response> {
    const since = Number(url.searchParams.get('since') ?? 0)
    if (!Number.isInteger(since) || since < 0) {
      throw new Refusal(400, 'since is a change number')
    }
    const rows = await database.all(
      `SELECT id, rev, seq, deleted FROM library
       WHERE owner = ? AND seq > ? ORDER BY seq LIMIT ${MOST_CHANGES}`,
      key,
      since,
    )
    const listed: Changes = {
      changes: rows.map((row) => ({
        id: String(row.id),
        rev: Number(row.rev),
        seq: Number(row.seq),
        deleted: row.deleted === 1,
      })),
      seq: await count(
        'SELECT COALESCE(MAX(seq), 0) AS count FROM library WHERE owner = ?',
        key,
      ),
      store: await store(),
      known: await isKnown(key),
    }
    return json(listed)
  }

  async function read(key: string, id: string, url: URL): Promise<Response> {
    const earlier = url.searchParams.get('rev')
    const [row] = earlier
      ? await database.all(
          `SELECT rev, body, 0 AS deleted FROM library_versions
           WHERE owner = ? AND id = ? AND rev = ?`,
          key,
          id,
          Number(earlier),
        )
      : await database.all(
          'SELECT rev, body, deleted FROM library WHERE owner = ? AND id = ?',
          key,
          id,
        )
    if (!row) throw new Refusal(404, 'No such score here')
    // A deleted score is gone, and the answer holds the sealed word that it
    // was, for another device to check before it deletes its own.
    return bytes(bytesOf(row.body), Number(row.rev), row.deleted ? 410 : 200)
  }

  // Refuses one more score that is not deleted than a key may have.
  async function refuseOneMore(key: string): Promise<void> {
    const scores = await count(
      `SELECT COUNT(*) AS count FROM library
       WHERE owner = ? AND deleted = 0`,
      key,
    )
    if (scores >= limits.scores) {
      throw new Refusal(507, 'This key has no room for another score here')
    }
  }

  async function isDeleted(key: string, id: string): Promise<boolean> {
    const deleted = await count(
      `SELECT COUNT(*) AS count FROM library
       WHERE owner = ? AND id = ? AND deleted = 1`,
      key,
      id,
    )
    return deleted > 0
  }

  async function write(
    key: string,
    id: string,
    request: Request,
    body: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    const isDelete = request.method === 'DELETE'
    const isNew = request.headers.get('If-None-Match') === '*'
    if (isNew && isDelete) throw new Refusal(400, 'Nothing to delete')
    if (isDelete && body.length > MOST_DELETED_BYTES) {
      throw new Refusal(413, 'Too large for the word that a score is deleted')
    }
    const base = isNew ? 0 : revOf(request.headers.get('If-Match'))
    await admit(key)
    if (!isDelete) {
      const used = await count(
        `SELECT (SELECT COALESCE(SUM(LENGTH(body)), 0) FROM library
                 WHERE owner = ?) +
                (SELECT COALESCE(SUM(LENGTH(body)), 0) FROM library_versions
                 WHERE owner = ?) AS count`,
        key,
        key,
      )
      if (used + body.length > limits.bytes) {
        throw new Refusal(507, 'This key has no more room here')
      }
    }
    const nextSeq =
      '(SELECT COALESCE(MAX(seq), 0) + 1 FROM library WHERE owner = ?)'
    let changed: number
    if (isNew) {
      await refuseOneMore(key)
      const entries = await count(
        'SELECT COUNT(*) AS count FROM library WHERE owner = ?',
        key,
      )
      if (entries >= limits.scores * ENTRIES_A_SCORE) {
        throw new Refusal(507, 'This key has no room for another entry here')
      }
      changed = await database.run(
        `INSERT INTO library (owner, id, rev, seq, body, written)
         VALUES (?, ?, 1, ${nextSeq}, ?, ?) ON CONFLICT DO NOTHING`,
        key,
        id,
        key,
        body,
        now(),
      )
    } else {
      // A deleted score that is put back is one more as well.
      if (!isDelete && (await isDeleted(key, id))) await refuseOneMore(key)
      await database.run(
        `INSERT OR IGNORE INTO library_versions
         SELECT owner, id, rev, body, written FROM library
         WHERE owner = ? AND id = ? AND rev = ?`,
        key,
        id,
        base,
      )
      // This one statement decides between two devices: it changes the row
      // only while the row is at the revision the writer names.
      changed = await database.run(
        `UPDATE library
         SET rev = rev + 1, seq = ${nextSeq}, body = ?, deleted = ?, written = ?
         WHERE owner = ? AND id = ? AND rev = ?`,
        key,
        body,
        isDelete ? 1 : 0,
        now(),
        key,
        id,
        base,
      )
    }
    if (changed === 0) {
      const current = await count(
        'SELECT rev AS count FROM library WHERE owner = ? AND id = ?',
        key,
        id,
      )
      throw new Refusal(412, 'The score is at another revision', {
        rev: current,
      })
    }
    // Nothing is kept of a deleted score but the word that it was, so that
    // deleting makes room.
    await database.run(
      'DELETE FROM library_versions WHERE owner = ? AND id = ? AND rev <= ?',
      key,
      id,
      isDelete ? base : base - KEPT_VERSIONS,
    )
    return bytes(new Uint8Array(), base + 1)
  }

  async function keepWrapped(
    key: string,
    name: string,
    wrapped: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    if (wrapped.length === 0 || wrapped.length > MOST_WRAPPED_BYTES) {
      throw new Refusal(413, 'Not a wrapped secret')
    }
    await admit(key)
    const kept = await count(
      'SELECT COUNT(*) AS count FROM passkeys WHERE owner = ? AND id <> ?',
      key,
      name,
    )
    if (kept >= MOST_PASSKEYS) {
      throw new Refusal(507, 'This key has no room for another passkey here')
    }
    // Only the key that stored a passkey's wrapped secret may replace it.
    const changed = await database.run(
      `INSERT INTO passkeys (id, owner, wrapped, written) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE
       SET wrapped = excluded.wrapped, written = excluded.written
       WHERE owner = excluded.owner`,
      name,
      key,
      wrapped,
      now(),
    )
    if (changed === 0) throw new Refusal(403, 'Another key’s passkey')
    return bytes(new Uint8Array())
  }

  async function readWrapped(name: string): Promise<Response> {
    const [row] = await database.all(
      'SELECT wrapped FROM passkeys WHERE id = ?',
      name,
    )
    if (!row) throw new Refusal(404, 'No such passkey here')
    return bytes(bytesOf(row.wrapped))
  }

  // The body of a request, refused before it is read when it says it is
  // larger than anything a place takes.
  async function bodyOf(request: Request): Promise<Uint8Array<ArrayBuffer>> {
    if (Number(request.headers.get('Content-Length')) > limits.scoreBytes) {
      throw new Refusal(413, 'Too large for this place')
    }
    const body = new Uint8Array(await request.arrayBuffer())
    if (body.length > limits.scoreBytes) {
      throw new Refusal(413, 'Too large for this place')
    }
    return body
  }

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const { method } = request
    const [, version, kind, rest, ...more] = url.pathname.split('/')
    if (version !== 'v1' || more.length > 0) throw new Refusal(404, 'No such')
    const name = nameOf(rest ?? '')
    if (name.length > LONGEST_ID) throw new Refusal(400, 'Too long a name')

    if (kind === 'place' && !name && method === 'GET') {
      const description: Description = {
        protocol: PROTOCOL,
        address: settings.address ?? url.origin,
        name: settings.name,
      }
      return json(description)
    }
    if (kind === 'keys' && name && method === 'GET') return readWrapped(name)

    const body = await bodyOf(request)
    if (kind === 'keys' && name && method === 'PUT') {
      return keepWrapped(await signer(request, url, body), name, body)
    }
    if (kind === 'library' && !name && method === 'PUT') {
      await admit(await signer(request, url, body))
      return bytes(new Uint8Array())
    }
    if (kind === 'library' && method === 'GET') {
      const key = await signer(request, url, body)
      return name ? read(key, name, url) : changes(key, url)
    }
    if (
      kind === 'library' &&
      name &&
      (method === 'PUT' || method === 'DELETE')
    ) {
      return write(await signer(request, url, body), name, request, body)
    }
    throw new Refusal(404, 'No such')
  }

  return async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: HEADERS })
    }
    try {
      return await answer(request)
    } catch (error) {
      if (error instanceof Refusal) {
        return refused(error.status, error.message, error.more)
      }
      // The reason goes to the place's own log, and the page that asked is
      // still given an answer it can read.
      console.error(error instanceof Error ? error.message : String(error))
      return refused(500, 'The place failed')
    }
  }
}
