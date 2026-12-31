// A Gakufu place: where a person's sealed scores are kept beyond their
// browser. One handler over any SQLite, written against what Node and a
// Cloudflare Worker share (requests, responses, Web Crypto), so the same
// code is the Node program and the Worker.
//
// A place knows a person only as the key that signs their requests, and
// holds only what it cannot read. Every write is signed, and names the
// revision it replaces, so of two devices writing at once one is refused.

import {
  besideKindOf,
  conditionOf,
  inviteHash,
  MOST_CHANGES,
  PROTOCOL,
  signerOf,
  type Asked,
  type Changes,
  type Description,
  type Room,
} from '@gakufu/place/protocol'
import { bytes, bytesOf, HEADERS, json, Refusal, refused } from './answers.ts'
import type { Database, Value } from './database.ts'
import { featuresIn } from './features.ts'
import type { FileStore } from './fileStore.ts'
import { ARE_ALL_THERE, filesIn, namedIn, statedHash } from './files.ts'
import { handoversIn } from './handovers.ts'
import { peopleIn, scoreRoomOf } from './people.ts'
import { senderOf } from './sender.ts'
import type { Settings } from './settings.ts'

// How long a key's last request is known to, in seconds: noting each would be
// a write for each.
const SEEN_TO = 60 * 60
// How many earlier revisions of a score are kept.
const KEPT_VERSIONS = 10
// How many invite codes one sender may try in a minute, the ones that let
// someone in not counted.
const TRIES_A_MINUTE = 20
const LONGEST_ID = 128
// The most bytes of the sealed word that a score was deleted, which is
// about 30. That word is kept for good, so that a device that was away for
// months still learns of it, and counts in the key's bytes alone.
const MOST_DELETED_BYTES = 128

// How many earlier revisions are kept of what has that id. Of what is written on
// a page there are none: two devices' lines are joined with nothing but the
// lines, and a page is written on many times.
function keptOf(id: string): number {
  return besideKindOf(id) === 'marks' ? 0 : KEPT_VERSIONS
}

function notKnown(): Refusal {
  return new Refusal(403, 'This place does not know this key', {
    reason: 'noNewKeys',
  })
}

function usedInvite(): Refusal {
  return new Refusal(403, 'This invite code was used', { reason: 'usedInvite' })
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

// Answers a request. `from` is the network address it was sent from, where
// the runtime knows it.
export type Handler = (request: Request, from?: string) => Promise<Response>

// A place over a database, and over what keeps the bytes of files where it
// has that: without it a place has no room for files.
export function createPlace(
  database: Database,
  settings: Settings,
  fileStore?: FileStore,
): Handler {
  const { limits } = settings
  const now = () => Math.floor(Date.now() / 1000)
  const files = filesIn(database, fileStore, limits, now)
  const people = peopleIn(database, fileStore !== undefined, limits, now)
  const handovers = handoversIn(database, now)
  const features = featuresIn(database)

  async function count(sql: string, ...values: Value[]): Promise<number> {
    const [row] = await database.all(sql, ...values)
    return Number(row?.count ?? 0)
  }

  // The key that signed a request, which is who asks, with the signature. The
  // request is checked as it arrived, and as made to this place's own address.
  async function signed(
    request: Request,
    url: URL,
    body: Asked['body'],
  ): Promise<{ key: string; signature: string }> {
    const signer = await signerOf(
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
    if ('refused' in signer) {
      throw new Refusal(
        401,
        'Not signed for this request, here and now',
        signer.refused === 'clock' ? { reason: 'clock' } : {},
      )
    }
    const { key } = signer
    const [owner] = await database.all(
      'SELECT blocked, seen FROM owners WHERE key = ?',
      key,
    )
    if (owner?.blocked) {
      throw new Refusal(403, 'This key is blocked here', { reason: 'blocked' })
    }
    if (owner && Number(owner.seen) <= now() - SEEN_TO) await noteSeen(key)
    return signer
  }

  // Only an admin's list shows it, so where it can't be written, as once a
  // day's writes are used up, what was asked is answered all the same.
  async function noteSeen(key: string): Promise<void> {
    try {
      await database.run('UPDATE owners SET seen = ? WHERE key = ?', now(), key)
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
    }
  }

  const signer = async (...asked: Parameters<typeof signed>) =>
    (await signed(...asked)).key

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

  // Counts one more code a sender tried this minute, and refuses it where
  // that is too many. One statement counts and decides, so that codes tried
  // at once are no way round it. Who tried one in an earlier minute is
  // forgotten here.
  async function countTry(minute: number, sender: string): Promise<void> {
    await database.run('DELETE FROM tries WHERE minute < ?', minute)
    const counted = await database.run(
      `INSERT INTO tries (minute, sender, count) VALUES (?, ?, 1)
       ON CONFLICT DO UPDATE SET count = count + 1
       WHERE count < ${TRIES_A_MINUTE}`,
      minute,
      sender,
    )
    if (counted === 0) {
      throw new Refusal(429, 'Too many codes were tried', {
        reason: 'tooManyTries',
      })
    }
  }

  // Refuses an invite code that lets nobody in, or not `key`, and gives the
  // hash of one that does. One that has let `key` in may do so again: its
  // answer may have been lost.
  async function goodInvite(
    code: Uint8Array<ArrayBuffer>,
    from: string | undefined,
    key?: string,
  ): Promise<string> {
    const minute = Math.floor(now() / 60)
    const sender = await senderOf(from)
    await countTry(minute, sender)
    const hash = await inviteHash(new TextDecoder().decode(code))
    const [invite] = await database.all(
      'SELECT used_by FROM invites WHERE hash = ?',
      hash,
    )
    if (!invite) {
      throw new Refusal(403, 'No such invite code', { reason: 'wrongInvite' })
    }
    if (invite.used_by !== null && invite.used_by !== key) throw usedInvite()
    await database.run(
      'UPDATE tries SET count = count - 1 WHERE minute = ? AND sender = ?',
      minute,
      sender,
    )
    return hash
  }

  // Makes a key known by an invite code. It is the code's first, or the one
  // it let in before.
  async function letIn(
    key: string,
    code: Uint8Array<ArrayBuffer>,
    from: string | undefined,
  ): Promise<void> {
    if (await isKnown(key)) return
    if (code.length === 0) throw notKnown()
    const hash = await goodInvite(code, from, key)
    // Of two keys that bring one code at once, this one statement lets one
    // in.
    const taken = await database.run(
      `UPDATE invites SET used_by = ?
       WHERE hash = ? AND (used_by IS NULL OR used_by = ?)`,
      key,
      hash,
      key,
    )
    if (taken === 0) throw usedInvite()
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
    const known = await isKnown(key)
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
      known,
      ...(known && { features: await features.onFor(key) }),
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

  // Refuses one more score than a key may have. What is deleted is not counted:
  // deleting must make room.
  async function refuseOneMore(key: string): Promise<void> {
    const scores = await count(
      'SELECT entries AS count FROM owners WHERE key = ?',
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

  // Keeps what a score holds as revision `base`, with the files that names,
  // before a write takes its place. A deletion is no version of it: there is
  // nothing in one to join two devices' changes from.
  async function keepEarlier(
    key: string,
    id: string,
    base: number,
  ): Promise<void> {
    await database.run(
      `INSERT OR IGNORE INTO library_version_files
       SELECT owner, id, rev, files FROM library
       WHERE owner = ? AND id = ? AND rev = ? AND deleted = 0
         AND files IS NOT NULL`,
      key,
      id,
      base,
    )
    // The oldest makes way for it in its own row, which writes a quarter fewer
    // rows than a new one and a deletion: a day has only so many.
    const replaced = await database.run(
      `UPDATE OR IGNORE library_versions
       SET rev = library.rev, body = library.body, written = library.written
       FROM library
       WHERE library_versions.owner = ? AND library_versions.id = ?
         AND library_versions.rev = ?
         AND library.owner = library_versions.owner
         AND library.id = library_versions.id
         AND library.rev = ? AND library.deleted = 0`,
      key,
      id,
      base - KEPT_VERSIONS,
      base,
    )
    if (replaced > 0) return
    await database.run(
      `INSERT OR IGNORE INTO library_versions
       SELECT owner, id, rev, body, written FROM library
       WHERE owner = ? AND id = ? AND rev = ? AND deleted = 0`,
      key,
      id,
      base,
    )
  }

  async function write(
    key: string,
    id: string,
    request: Request,
    url: URL,
    body: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    const isDelete = request.method === 'DELETE'
    const isNew = request.headers.get('If-None-Match') === '*'
    if (isNew && isDelete) throw new Refusal(400, 'Nothing to delete')
    if (isDelete && body.length > MOST_DELETED_BYTES) {
      throw new Refusal(413, 'Too large for the word that a score is deleted')
    }
    const base = isNew ? 0 : revOf(request.headers.get('If-Match'))
    if (!(await isKnown(key))) throw notKnown()
    // Of a deleted score nothing is left that names a file.
    const named = isDelete ? [] : namedIn(url)
    const list = JSON.stringify(named ?? [])
    const kept = isDelete ? 0 : keptOf(id)
    const areAllThere = [key, list, list]
    if (!isDelete) {
      const used = await count(
        'SELECT score_bytes AS count FROM owners WHERE key = ?',
        key,
      )
      const isPast = used + body.length + list.length > limits.bytes
      if (isPast) {
        throw new Refusal(507, 'This key has no more room here')
      }
    }
    const nextSeq =
      '(SELECT COALESCE(MAX(seq), 0) + 1 FROM library WHERE owner = ?)'
    let changed: number
    if (isNew) {
      await refuseOneMore(key)
      changed = await database.run(
        `INSERT INTO library (owner, id, rev, seq, body, written, files)
         SELECT ?, ?, 1, ${nextSeq}, ?, ?, NULLIF(?, '[]')
         WHERE ${ARE_ALL_THERE} ON CONFLICT DO NOTHING`,
        key,
        id,
        key,
        body,
        now(),
        list,
        ...areAllThere,
      )
    } else {
      // A deleted score that is put back is one more as well.
      if (!isDelete && (await isDeleted(key, id))) await refuseOneMore(key)
      await files.mark(key, id)
      if (kept > 0) await keepEarlier(key, id, base)
      // This one statement decides between two devices: it changes the row
      // only while the row is at the revision the writer names. A writer
      // that doesn't say which files the score names is from before there
      // were any, and leaves those it named.
      changed = await database.run(
        `UPDATE library
         SET rev = rev + 1, seq = ${nextSeq}, body = ?, deleted = ?,
             written = ?, files = ${named ? "NULLIF(?, '[]')" : 'files'}
         WHERE owner = ? AND id = ? AND rev = ? AND ${ARE_ALL_THERE}`,
        key,
        body,
        isDelete ? 1 : 0,
        now(),
        ...(named ? [list] : []),
        key,
        id,
        base,
        ...areAllThere,
      )
    }
    if (changed === 0) {
      const current = await count(
        'SELECT rev AS count FROM library WHERE owner = ? AND id = ?',
        key,
        id,
      )
      if (current === base) {
        throw new Refusal(409, 'The score names a file that is not here', {
          reason: 'noFile',
        })
      }
      throw new Refusal(412, 'The score is at another revision', {
        rev: current,
      })
    }
    // Nothing is kept of a deleted score but the word that it was, so that
    // deleting makes room.
    for (const table of ['library_versions', 'library_version_files']) {
      await database.run(
        `DELETE FROM ${table} WHERE owner = ? AND id = ? AND rev <= ?`,
        key,
        id,
        base - kept,
      )
    }
    await files.sweep()
    return bytes(new Uint8Array(), base + 1)
  }

  // What a key uses of the place, and the most it may.
  async function room(key: string): Promise<Response> {
    const [row] = await database.all(
      'SELECT score_bytes, file_bytes, room, is_admin, entries FROM owners WHERE key = ?',
      key,
    )
    if (!row) throw notKnown()
    const hasFiles = fileStore !== undefined
    const said: Room = {
      used: Number(row.score_bytes) + Number(row.file_bytes),
      limit: hasFiles ? Number(row.room ?? limits.person) : limits.bytes,
      scores: scoreRoomOf(row, limits),
      hasFiles,
      isAdmin: row.is_admin === 1,
    }
    return json(said)
  }

  // A request about one of a key's files.
  async function file(
    request: Request,
    url: URL,
    id: string,
  ): Promise<Response> {
    const { method } = request
    if (method === 'PUT') {
      // A part is too large to be read just to know who sent it, in the time
      // a Worker has. What it hashes to is in its address, which is signed,
      // and what stores it takes nothing else.
      const key = await signer(request, url, { sha256: statedHash(url) })
      if (!(await isKnown(key))) throw notKnown()
      const answered = await files.put(key, id, url, request)
      await files.sweep()
      return answered
    }
    const key = await signer(request, url, await bodyOf(request))
    if (method === 'DELETE') {
      const answered = await files.remove(key, id)
      await files.sweep()
      return answered
    }
    if (method !== 'GET') throw new Refusal(404, 'No such')
    return url.searchParams.has('part')
      ? files.read(key, id, url)
      : files.describe(key, id)
  }

  // A request of an admin's: about the people here, the codes that let them in,
  // or the features being tried. Nobody else is answered any.
  async function byAdmin(
    request: Request,
    url: URL,
    kind: 'people' | 'invites' | 'features',
    name: string,
  ): Promise<Response> {
    const { method } = request
    const body = await bodyOf(request)
    const { key, signature } = await signed(request, url, body)
    await people.refuseOthers(key)
    if (method !== 'GET') await people.takeOnce(signature)
    if (kind === 'people') {
      if (!name && method === 'GET') return people.list()
      if (name && method === 'PUT') return people.change(key, name, body)
    } else if (kind === 'features') {
      if (!name && method === 'GET') return features.list(key)
      if (name && method === 'PUT') return features.set(key, name, body)
    } else if (name) {
      if (method === 'PUT') return people.invite(name, body)
      if (method === 'DELETE') return people.cancel(name)
    }
    throw new Refusal(404, 'No such')
  }

  // A person's secret on its way to a new device of theirs.
  async function handover(
    request: Request,
    url: URL,
    name: string,
    body: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    await handovers.dropOld()
    if (request.method === 'POST') return handovers.take(name)
    const key = await signer(request, url, body)
    if (request.method === 'GET') return handovers.standing(key, name)
    if (!(await isKnown(key))) throw notKnown()
    if (request.method === 'DELETE') await handovers.takeBack(key, name)
    else await handovers.leave(key, name, body)
    return bytes(new Uint8Array())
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

  const answer: Handler = async (request, from) => {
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
      }
      return json(description)
    }

    if (kind === 'files' && name) return file(request, url, name)
    if (kind === 'files' && method === 'GET') {
      return files.lacking(await signer(request, url, await bodyOf(request)))
    }
    if (kind === 'people' || kind === 'invites' || kind === 'features') {
      return byAdmin(request, url, kind, name)
    }
    const body = await bodyOf(request)
    if (kind === 'room' && !name && method === 'GET') {
      return room(await signer(request, url, body))
    }
    if (kind === 'invite' && !name && method === 'POST') {
      await goodInvite(body, from)
      return bytes(new Uint8Array())
    }
    if (
      kind === 'handover' &&
      name &&
      ['PUT', 'GET', 'POST', 'DELETE'].includes(method)
    ) {
      return handover(request, url, name, body)
    }
    if (kind === 'library' && !name && method === 'PUT') {
      await letIn(await signer(request, url, body), body, from)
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
      return write(await signer(request, url, body), name, request, url, body)
    }
    throw new Refusal(404, 'No such')
  }

  return async (request, from) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: HEADERS })
    }
    try {
      return await answer(request, from)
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
