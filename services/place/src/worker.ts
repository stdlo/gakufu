// The place as a Cloudflare Worker, over the D1 database bound as `DB`, and
// the R2 bucket bound as `FILES` where there is one. The tables are made by
// `wrangler d1 migrations apply`.

import { Refusal } from './answers.ts'
import { createPlace, type Handler } from './place.ts'
import { readSettings, type Environment } from './settings.ts'
import type { Row, Value } from './database.ts'
import type { FileStore } from './fileStore.ts'

// What of D1's binding the place uses.
type D1 = {
  prepare(sql: string): {
    bind(...values: Value[]): {
      all(): Promise<{ results: Row[] }>
      run(): Promise<{ meta: { changes: number } }>
    }
  }
}

// What of an R2 bucket's binding the place uses.
type R2 = {
  put(
    key: string,
    value: ReadableStream<Uint8Array<ArrayBuffer>>,
    options: { sha256: string },
  ): Promise<{ size: number }>
  get(
    key: string,
  ): Promise<{ body: ReadableStream<Uint8Array<ArrayBuffer>> } | null>
  head(key: string): Promise<object | null>
  delete(keys: string[]): Promise<void>
}

// The bucket as where the bytes of files are. They go through as they come:
// the bucket itself checks their hash, and takes only what says how long it
// is, so a Worker spends none of its short time on them.
function bucketAt(bucket: R2): FileStore {
  return {
    async put(key, body, bytes, sha256) {
      const { size } = await bucket.put(key, body, { sha256 })
      if (size === bytes) return
      await bucket.delete([key])
      throw new Error('A part is not as long as it said')
    },
    async get(key) {
      const held = await bucket.get(key)
      return held?.body
    },
    has: async (key) => (await bucket.head(key)) !== null,
    delete: (keys) => bucket.delete(keys),
  }
}

// How D1 says that a free account has read or written as many rows as it may
// in a day. Until midnight UTC it then does nothing more.
const DAY_OVER = /daily row (read|write) limit/

// What a statement on D1 gives, or the refusal that says that the day is over.
async function unlessDayOver<T>(ran: Promise<T>): Promise<T> {
  try {
    return await ran
  } catch (error) {
    if (!(error instanceof Error && DAY_OVER.test(error.message))) throw error
    throw new Refusal(503, 'The database did all it may today', {
      reason: 'dayOver',
    })
  }
}

let place: Handler | undefined

export default {
  fetch(
    request: Request,
    env: Environment & { DB: D1; FILES?: R2 },
  ): Promise<Response> {
    place ??= createPlace(
      {
        all: async (sql, ...values) =>
          (
            await unlessDayOver(
              env.DB.prepare(sql)
                .bind(...values)
                .all(),
            )
          ).results,
        run: async (sql, ...values) =>
          (
            await unlessDayOver(
              env.DB.prepare(sql)
                .bind(...values)
                .run(),
            )
          ).meta.changes,
      },
      readSettings(env),
      env.FILES && bucketAt(env.FILES),
    )
    // Cloudflare writes the address that reached it in this header.
    const from = request.headers.get('CF-Connecting-IP') ?? undefined
    return place(request, from)
  },
}
