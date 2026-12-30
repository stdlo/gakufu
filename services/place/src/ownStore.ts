// The database of the user's own place, for the commands that are run where
// it is set up. With `PLACE_DB` naming the Node place's SQLite file it is that
// one, and without it the one on Cloudflare, or the one that options tell
// wrangler of, such as `--local`. Wrangler reads `wrangler.own.toml` where
// there is one: the settings of the user's own place, which git ignores.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import type { Row } from './database.ts'

const OWN_SETTINGS = 'wrangler.own.toml'

function runOnCloudflare(statement: string, options: string[]): Row[] {
  const service = fileURLToPath(new URL('..', import.meta.url))
  const where = options.length > 0 ? options : ['--remote']
  const hasOwn = existsSync(join(service, OWN_SETTINGS))
  const settings = hasOwn ? ['--config', OWN_SETTINGS] : []
  const run = spawnSync(
    'node_modules/.bin/wrangler',
    [
      ...['d1', 'execute', 'gakufu-place', ...where, ...settings],
      ...['--json', '--command', statement],
    ],
    // Told that nobody is there to answer, wrangler asks nothing.
    { cwd: service, env: { ...process.env, CI: 'true' }, encoding: 'utf8' },
  )
  if (run.error) throw run.error
  if (run.status !== 0) {
    throw new Error(`Nothing was changed. ${run.stdout}${run.stderr}`)
  }
  const [ran]: { results: Row[] }[] = JSON.parse(
    run.stdout.slice(run.stdout.indexOf('[')),
  )
  return ran?.results ?? []
}

// Runs one statement on it, and gives the rows it returns.
export function runOnOwn(statement: string, options: string[]): Row[] {
  const file = process.env.PLACE_DB
  if (!file) return runOnCloudflare(statement, options)
  const database = new DatabaseSync(file)
  try {
    return database.prepare(statement).all()
  } finally {
    database.close()
  }
}
