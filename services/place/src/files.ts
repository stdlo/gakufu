// The files a person keeps beside their scores, sealed as those are: pages of
// a book, too large for a row. A file has the id its device made for it, and
// comes in parts, each a request of its own.
//
// What is stored is never more than what is counted, and a file goes only
// once no score names it:
//
// - A part has its row, which counts its bytes, before the bytes are stored
//   and until they are gone.
// - A score is written with the list of the files it names, in one statement
//   with the check that each is there whole. A revision that is still given
//   out still has its list.
// - A file is dropped in one statement with the check that no list has it.
//   So of a score that names a file and a sweep that drops it, one is first,
//   and the other sees it.
// - A file that no list has is dropped a month after the last write of a
//   score that named it, or after its last part came, which leaves a device
//   that was away the time to put its score back. One whose upload broke off
//   can be named by nothing, and has a week.

import {
  FILE_PART_BYTES,
  MOST_NAMED,
  MOST_PARTS,
  SEAL_BYTES,
  type FileHeld,
  type FilesLacking,
} from '@gakufu/place/protocol'
import { bytes, HEADERS, json, Refusal } from './answers.ts'
import type { Database } from './database.ts'
import type { FileStore } from './fileStore.ts'
import type { Limits } from './settings.ts'

const HOUR = 60 * 60
const DAY = 24 * HOUR
// How long a file is kept that no score names, and one that is not whole. A
// day more than the thirty that are promised, since what a write marks is
// marked once a day.
const UNNAMED_LASTS = 31 * DAY
const BROKEN_OFF_LASTS = 7 * DAY
// How long the bytes of a part may still be on their way: longer than any
// request lasts.
const ON_ITS_WAY = DAY
// How many files one request looks at on its way, of those that are due.
const SWEPT_AT_ONCE = 5

const FILE_ID = /^[\w-]{22}$/

// Whether a score, or what one held before its last writes, names the file of
// the row of `files` this stands in a statement on.
const IS_NAMED = `(EXISTS (
    SELECT 1 FROM library, json_each(library.files) AS named
    WHERE library.owner = files.owner AND library.files IS NOT NULL
      AND named.value = files.id
  ) OR EXISTS (
    SELECT 1 FROM library_version_files AS earlier,
                  json_each(earlier.files) AS named
    WHERE earlier.owner = files.owner AND named.value = files.id))`

// Whether every part of the file of the row of `files` this stands in a
// statement on is there. It is counted each time, and noted nowhere, so that no
// statement that fails can leave it said wrongly.
const IS_WHOLE = `(files.parts = (
  SELECT COUNT(*) FROM file_parts
  WHERE file_parts.stem = files.stem AND file_parts.is_held = 1))`

// Whether every file of a JSON list is there whole, for its three values: the
// owner, and the list twice.
export const ARE_ALL_THERE = `(
  SELECT COUNT(*) FROM files
  WHERE owner = ? AND is_dropped = 0 AND ${IS_WHOLE}
    AND id IN (SELECT value FROM json_each(?))) = json_array_length(?)`

function noFile(): Refusal {
  return new Refusal(404, 'No such file here', { reason: 'noFile' })
}

function isFileId(id: string): boolean {
  return FILE_ID.test(id)
}

// The files that a write of a score says it names, or nothing for a write
// that doesn't say: an app from before there were files.
export function namedIn(url: URL): string[] | undefined {
  const said = url.searchParams.get('files')
  if (said === null) return undefined
  const ids = [...new Set(said.split(',').filter((id) => id !== ''))]
  if (ids.length > MOST_NAMED || !ids.every(isFileId)) {
    throw new Refusal(400, 'Not a list of files')
  }
  return ids
}

// The SHA-256 that a request says its body has. It is part of what is signed.
export function statedHash(url: URL): string {
  const stated = url.searchParams.get('sha256') ?? ''
  if (!/^[0-9a-f]{64}$/.test(stated)) {
    throw new Refusal(400, 'A part is sent with its SHA-256')
  }
  return stated
}

function numberIn(url: URL, name: string, most: number): number {
  const number = Number(url.searchParams.get(name))
  if (!Number.isInteger(number) || number < 1 || number > most) {
    throw new Refusal(400, `${name} is a number from 1 to ${most}`)
  }
  return number
}

const keyOf = (stem: string, part: number) => `${stem}-${part}`

// The files of one place, by its clock, `now`, in seconds. `store` is where
// their bytes are, where the place was given one.
export function filesIn(
  database: Database,
  store: FileStore | undefined,
  limits: Limits,
  now: () => number,
) {
  function stored(): FileStore {
    if (!store) {
      throw new Refusal(507, 'This place has no room for files', {
        reason: 'noFiles',
      })
    }
    return store
  }

  async function there(key: string, id: string) {
    const [row] = await database.all(
      `SELECT stem, parts FROM files
       WHERE owner = ? AND id = ? AND is_dropped = 0`,
      key,
      id,
    )
    return row && { stem: String(row.stem), parts: Number(row.parts) }
  }

  // The file a part is of, begun where it is not there yet.
  async function begun(key: string, id: string, parts: number) {
    const stem = crypto.randomUUID().replaceAll('-', '')
    await database.run(
      `INSERT OR IGNORE INTO files (stem, owner, id, parts, due)
       SELECT ?, key, ?, ?, ? FROM owners WHERE key = ? AND file_count < ?`,
      stem,
      id,
      parts,
      now() + BROKEN_OFF_LASTS,
      key,
      limits.files,
    )
    const file = await there(key, id)
    if (!file) {
      throw new Refusal(507, 'This key has no room for another file here', {
        reason: 'roomFull',
      })
    }
    if (file.parts !== parts) {
      throw new Refusal(409, 'The file has another number of parts')
    }
    return file
  }

  // Why a part was given no room.
  async function whyNoRoom(key: string, size: number): Promise<Refusal> {
    const [row] = await database.all(
      `SELECT score_bytes + file_bytes AS used, room FROM owners
       WHERE key = ?`,
      key,
    )
    const isOwnFull =
      Number(row?.used) + size > Number(row?.room ?? limits.person)
    return isOwnFull
      ? new Refusal(507, 'This key has no more room for files here', {
          reason: 'roomFull',
        })
      : new Refusal(507, 'This place has no more room for files', {
          reason: 'serverFull',
        })
  }

  // Counts the bytes of a part before they are stored, and resolves with
  // whether they are still to be. One statement counts and decides, so that
  // parts sent at once are no way past a limit.
  async function reserve(
    key: string,
    stem: string,
    part: number,
    size: number,
  ): Promise<boolean> {
    // A part that began to come before and never did is counted already.
    const again = await database.run(
      `UPDATE file_parts SET begun = ?
       WHERE stem = ? AND part = ? AND bytes = ? AND is_held = 0`,
      now(),
      stem,
      part,
      size,
    )
    if (again > 0) return true
    const [row] = await database.all(
      'SELECT is_held FROM file_parts WHERE stem = ? AND part = ?',
      stem,
      part,
    )
    if (row?.is_held === 1) return false
    if (row) throw new Refusal(409, 'The part has another length')
    const counted = await database.run(
      `INSERT INTO file_parts (stem, part, owner, bytes, begun)
       SELECT files.stem, ?, owners.key, ?, ?
       FROM files JOIN owners ON owners.key = files.owner
       WHERE files.stem = ? AND files.is_dropped = 0
         AND score_bytes + file_bytes + ? <= COALESCE(room, ?)
         AND (SELECT SUM(score_bytes + file_bytes) FROM owners) + ? <= ?
       ON CONFLICT DO NOTHING`,
      part,
      size,
      now(),
      stem,
      size,
      limits.person,
      size,
      limits.everyone,
    )
    if (counted > 0) return true
    // Another device may have begun the same part since it was looked for.
    const [begunSince] = await database.all(
      'SELECT part FROM file_parts WHERE stem = ? AND part = ? AND bytes = ?',
      stem,
      part,
      size,
    )
    if (!begunSince) throw await whyNoRoom(key, size)
    return true
  }

  // Counts one more part sent today, and refuses it where that is too many.
  // The rows of earlier days go here.
  async function countPut(key: string): Promise<void> {
    const day = Math.floor(now() / DAY)
    await database.run('DELETE FROM file_puts WHERE day < ?', day)
    const counted = await database.run(
      `INSERT INTO file_puts (day, owner, count)
       SELECT ?, ?, 1
       WHERE (SELECT COALESCE(SUM(count), 0) FROM file_puts WHERE day = ?) < ?
       ON CONFLICT DO UPDATE SET count = count + 1 WHERE count < ?`,
      day,
      key,
      day,
      limits.putsADay,
      limits.personPutsADay,
    )
    if (counted === 0) {
      throw new Refusal(429, 'Too many parts of files were sent today', {
        reason: 'manyFiles',
      })
    }
  }

  // Gives a file that a part came of a week more for the next, or, with its
  // last, a month to be named.
  async function noteArrived(stem: string): Promise<void> {
    await database.run(
      `UPDATE files SET due = CASE WHEN ${IS_WHOLE} THEN ? ELSE ? END
       WHERE stem = ? AND is_dropped = 0`,
      now() + UNNAMED_LASTS,
      now() + BROKEN_OFF_LASTS,
      stem,
    )
  }

  // Notes that the bytes of some parts are gone from under the place, so that a
  // device that still has the file sends them again.
  async function noteLost(stem: string, parts: number[]): Promise<void> {
    await database.run(
      `UPDATE file_parts SET is_held = 0
       WHERE stem = ? AND is_held = 1
         AND part IN (SELECT value FROM json_each(?))`,
      stem,
      JSON.stringify(parts),
    )
  }

  // Stores one part of a file. A part that is there already is left as it
  // is, so that a file put twice is one file.
  async function put(
    key: string,
    id: string,
    url: URL,
    request: Request,
  ): Promise<Response> {
    const bucket = stored()
    if (!isFileId(id)) throw new Refusal(400, 'Not a file’s id')
    const parts = numberIn(url, 'of', MOST_PARTS)
    const part = numberIn(url, 'part', parts)
    const length = request.headers.get('Content-Length')
    if (length === null) throw new Refusal(411, 'A part says how long it is')
    const size = Number(length)
    if (size > FILE_PART_BYTES + SEAL_BYTES) {
      throw new Refusal(413, 'Too large for one part of a file')
    }
    if (size < 1 || !request.body) throw new Refusal(400, 'An empty part')
    const { stem } = await begun(key, id, parts)
    if (await reserve(key, stem, part, size)) {
      await countPut(key)
      await bucket.put(keyOf(stem, part), request.body, size, statedHash(url))
      await database.run(
        'UPDATE file_parts SET is_held = 1 WHERE stem = ? AND part = ?',
        stem,
        part,
      )
      await noteArrived(stem)
    }
    return bytes(new Uint8Array())
  }

  // How much of a file is there, by the store itself: a device may delete its
  // own on this word.
  async function describe(key: string, id: string): Promise<Response> {
    const bucket = stored()
    const file = await there(key, id)
    if (!file) throw noFile()
    const rows = await database.all(
      `SELECT part FROM file_parts WHERE stem = ? AND is_held = 1
       ORDER BY part`,
      file.stem,
    )
    const parts = rows.map(({ part }) => Number(part))
    const areThere = await Promise.all(
      parts.map((part) => bucket.has(keyOf(file.stem, part))),
    )
    const lost = parts.filter((_, index) => !areThere[index])
    if (lost.length > 0) await noteLost(file.stem, lost)
    const held: FileHeld = {
      parts: file.parts,
      held: parts.filter((_, index) => areThere[index]),
    }
    return json(held)
  }

  // Which files a key's scores name that are not there whole, by what is known
  // of them here.
  async function lacking(key: string): Promise<Response> {
    stored()
    const rows = await database.all(
      `SELECT DISTINCT named.value AS id
       FROM library, json_each(library.files) AS named
       WHERE library.owner = ? AND library.files IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM files
           WHERE files.owner = library.owner AND files.id = named.value
             AND files.is_dropped = 0 AND ${IS_WHOLE})`,
      key,
    )
    const said: FilesLacking = { lacking: rows.map(({ id }) => String(id)) }
    return json(said)
  }

  async function read(key: string, id: string, url: URL): Promise<Response> {
    const bucket = stored()
    const part = numberIn(url, 'part', MOST_PARTS)
    const file = await there(key, id)
    const body = file && (await bucket.get(keyOf(file.stem, part)))
    if (body) {
      return new Response(body, {
        headers: { ...HEADERS, 'Content-Type': 'application/octet-stream' },
      })
    }
    if (file) await noteLost(file.stem, [part])
    throw noFile()
  }

  // Takes away the bytes of a file that is dropped, and then their rows. A
  // part that may still be on its way is left for later.
  async function clear(stem: string): Promise<void> {
    const rows = await database.all(
      `SELECT part FROM file_parts
       WHERE stem = ? AND (is_held = 1 OR begun < ?)`,
      stem,
      now() - ON_ITS_WAY,
    )
    const parts = rows.map(({ part }) => Number(part))
    if (parts.length > 0) {
      await stored().delete(parts.map((part) => keyOf(stem, part)))
      await database.run(
        `DELETE FROM file_parts
         WHERE stem = ? AND part IN (SELECT value FROM json_each(?))`,
        stem,
        JSON.stringify(parts),
      )
    }
    const gone = await database.run(
      `DELETE FROM files WHERE stem = ? AND NOT EXISTS (
         SELECT 1 FROM file_parts WHERE stem = files.stem)`,
      stem,
    )
    if (gone === 0) {
      await database.run(
        'UPDATE files SET due = ? WHERE stem = ?',
        now() + ON_ITS_WAY,
        stem,
      )
    }
  }

  // Drops a file of a key's that no score names, and makes its room free at
  // once.
  async function remove(key: string, id: string): Promise<Response> {
    stored()
    const file = await there(key, id)
    if (file) {
      const dropped = await database.run(
        `UPDATE files SET is_dropped = 1, due = 0
         WHERE stem = ? AND NOT ${IS_NAMED}`,
        file.stem,
      )
      if (dropped === 0) throw new Refusal(409, 'A score names this file')
      await clear(file.stem)
    }
    return bytes(new Uint8Array())
  }

  // Marks the files that a score names, or named before its last writes, to
  // be looked at in a month, before the score is written: the write may be
  // what ends that.
  async function mark(key: string, score: string): Promise<void> {
    if (!store) return
    await database.run(
      `UPDATE files SET due = ?
       WHERE owner = ? AND is_dropped = 0 AND (due IS NULL OR due < ?)
         AND id IN (
           SELECT value FROM library, json_each(library.files)
           WHERE library.owner = ? AND library.id = ?
           UNION
           SELECT value FROM library_version_files AS earlier,
                             json_each(earlier.files)
           WHERE earlier.owner = ? AND earlier.id = ?)`,
      now() + UNNAMED_LASTS,
      key,
      now() + UNNAMED_LASTS - DAY,
      key,
      score,
      key,
      score,
    )
  }

  async function sweepOne(stem: string): Promise<void> {
    const at = now()
    const dropped = await database.run(
      `UPDATE files SET is_dropped = 1, due = 0
       WHERE stem = ? AND due <= ? AND (is_dropped = 1 OR NOT ${IS_NAMED})`,
      stem,
      at,
    )
    if (dropped > 0) return clear(stem)
    // It is named, and is looked at again after the next write of a score
    // that names it, which may have been made just now.
    await database.run(
      'UPDATE files SET due = NULL WHERE stem = ? AND due <= ?',
      stem,
      at,
    )
  }

  // Looks at a few of the files that are due, whoever's they are, and drops
  // those that no score names. It is done on the way of a request that
  // writes, which it never fails.
  async function sweep(): Promise<void> {
    if (!store) return
    try {
      const due = await database.all(
        `SELECT stem FROM files WHERE due <= ? ORDER BY due
         LIMIT ${SWEPT_AT_ONCE}`,
        now(),
      )
      for (const { stem } of due) await sweepOne(String(stem))
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
    }
  }

  return { put, describe, lacking, read, remove, mark, sweep }
}
