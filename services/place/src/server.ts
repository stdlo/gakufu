// The place as a Node program, over one SQLite file.

import { readdirSync, readFileSync } from 'node:fs'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { FILE_PART_BYTES, SEAL_BYTES } from '@gakufu/place/protocol'
import { refused } from './answers.ts'
import { folderAt } from './folder.ts'
import { createPlace } from './place.ts'
import type { Settings } from './settings.ts'

const MIGRATIONS = new URL('../migrations/', import.meta.url)

// Makes the tables a database file does not have yet: each file of
// `migrations`, in the order of their names, the same files D1 is given. As
// D1 does, it keeps the names of those it has had, so that one whose number
// was left free for it is not passed over. A database from before that has
// only their count.
function migrate(database: DatabaseSync): void {
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .toSorted()
  database.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)')
  const note = database.prepare('INSERT INTO migrations (name) VALUES (?)')
  const had = () =>
    database
      .prepare('SELECT name FROM migrations')
      .all()
      .map(({ name }) => String(name))
  if (had().length === 0) {
    const counted = database.prepare('PRAGMA user_version').get()
    const done = Number(counted?.user_version ?? 0)
    database.exec('BEGIN')
    for (const name of files.slice(0, done)) note.run(name)
    database.exec('COMMIT')
  }
  const done = new Set(had())
  for (const name of files) {
    if (done.has(name)) continue
    database.exec('BEGIN')
    database.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'))
    note.run(name)
    database.exec('COMMIT')
  }
}

// The body of a request, or nothing once it is larger than `most` bytes.
async function bodyOf(
  incoming: IncomingMessage,
  most: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of incoming) {
    size += chunk.length
    if (size > most) return undefined
    chunks.push(chunk)
  }
  return new Uint8Array(Buffer.concat(chunks))
}

// The address a request was sent from. A proxy adds the one it had the
// request from at the end of `X-Forwarded-For`, and what stands before that
// is only what the sender wrote there.
function senderAddress(
  incoming: IncomingMessage,
  headers: Headers,
  isBehindProxy: boolean,
): string | undefined {
  if (!isBehindProxy) return incoming.socket.remoteAddress
  return headers.get('X-Forwarded-For')?.split(',').at(-1)?.trim()
}

export type Started = { port: number; stop: () => Promise<void> }

// Starts the place on `port`, or on a free one for 0, with its scores in
// the SQLite file at `file`, and people's files in the folder at `folder`.
// Without one it keeps no files.
export async function startPlace(
  settings: Settings,
  file: string,
  port: number,
  folder?: string,
): Promise<Started> {
  const database = new DatabaseSync(file)
  migrate(database)
  const place = createPlace(
    {
      all: async (sql, ...values) => database.prepare(sql).all(...values),
      run: async (sql, ...values) =>
        Number(database.prepare(sql).run(...values).changes),
    },
    settings,
    folder === undefined ? undefined : await folderAt(folder),
  )
  // The longest body that is taken: a score's, or that of a file's part.
  const longest = Math.max(
    settings.limits.scoreBytes,
    folder === undefined ? 0 : FILE_PART_BYTES + SEAL_BYTES,
  )
  // Sends an answer as the handler made it, with the headers that let a
  // page of another site read it.
  async function send(
    outgoing: ServerResponse,
    response: Response,
  ): Promise<void> {
    outgoing
      .writeHead(response.status, Object.fromEntries(response.headers))
      .end(new Uint8Array(await response.arrayBuffer()))
  }
  const server = createServer((incoming, outgoing) => {
    const respond = async () => {
      const { method = 'GET', url = '/' } = incoming
      const body = await bodyOf(incoming, longest)
      if (!body) {
        // The rest of the body is not read, so the connection ends here.
        outgoing.setHeader('Connection', 'close')
        await send(outgoing, refused(413, 'Too large for this place'))
        return
      }
      const headers = new Headers()
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (typeof value === 'string') headers.set(name, value)
      }
      const response = await place(
        new Request(`http://${incoming.headers.host ?? 'localhost'}${url}`, {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : body,
        }),
        senderAddress(incoming, headers, settings.isBehindProxy),
      )
      await send(outgoing, response)
    }
    respond().catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error))
      if (outgoing.headersSent) outgoing.end()
      else void send(outgoing, refused(500, 'The place failed'))
    })
  })
  await new Promise<void>((resolve) => server.listen(port, resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  return {
    port: bound.port,
    stop: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          database.close()
          if (error) reject(error)
          else resolve()
        })
        server.closeAllConnections()
      }),
  }
}
