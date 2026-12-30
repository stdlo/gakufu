// The place as a Cloudflare Worker, over the D1 database bound as `DB`.
// Its tables are made by `wrangler d1 migrations apply`.

import { createPlace, type Handler } from './place.ts'
import { readSettings, type Environment } from './settings.ts'
import type { Row, Value } from './database.ts'

// What of D1's binding the place uses.
type D1 = {
  prepare(sql: string): {
    bind(...values: Value[]): {
      all(): Promise<{ results: Row[] }>
      run(): Promise<{ meta: { changes: number } }>
    }
  }
}

let place: Handler | undefined

export default {
  fetch(request: Request, env: Environment & { DB: D1 }): Promise<Response> {
    place ??= createPlace(
      {
        all: async (sql, ...values) =>
          (
            await env.DB.prepare(sql)
              .bind(...values)
              .all()
          ).results,
        run: async (sql, ...values) =>
          (
            await env.DB.prepare(sql)
              .bind(...values)
              .run()
          ).meta.changes,
      },
      readSettings(env),
    )
    // Cloudflare writes the address that reached it in this header.
    const from = request.headers.get('CF-Connecting-IP') ?? undefined
    return place(request, from)
  },
}
