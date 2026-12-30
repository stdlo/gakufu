// The place as a Node program, over one SQLite file.

import { readdirSync, readFileSync } from 'node:fs'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { refused } from './answers.ts'
import { createPlace } from './place.ts'
import type { Settings } from './settings.ts'

const MIGRATIONS = new URL('../migrations/', import.meta.url)

// Makes the tables a database file does not have yet: each file of
// `migrations`, in the order of their names, the same files D1 is given.
// The file's own counter says how many it has had.
function migrate(database: DatabaseSync): void {
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .toSorted()
  const row = database.prepare('PRAGMA user_version').get()
  const done = Number(row?.user_version ?? 0)
  for (const [index, name] of files.entries()) {
    if (index < done) continue
    database.exec('BEGIN')
    database.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'))
    database.exec(`PRAGMA user_version = ${index + 1}`)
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
// the SQLite file at `file`.
export async function startPlace(
  settings: Settings,
  file: string,
  port: number,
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
      const body = await bodyOf(incoming, settings.limits.scoreBytes)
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
