// Makes invite codes, each of which lets one new person in, once:
// `node src/invite.ts <how many>`. The place is given their hashes, and the
// codes are shown here and nowhere again. With `PLACE_DB` naming the Node
// place's SQLite file they are for that place, and without it for the one
// on Cloudflare, or for the one the options after the number tell wrangler
// of, such as `--local`. Wrangler reads `wrangler.own.toml` where there is one:
// the settings of the user's own place, which git ignores.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { inviteHash, inviteOf, newInvite } from '@gakufu/place/protocol'

const MOST = 100
const OWN_SETTINGS = 'wrangler.own.toml'

const [typed, ...options] = process.argv.slice(2)
const count = Number(typed)
if (!Number.isInteger(count) || count < 1 || count > MOST) {
  throw new Error(`Say how many, from 1 to ${MOST}: node src/invite.ts 10`)
}

const codes = Array.from({ length: count }, newInvite)
const hashes = await Promise.all(
  codes.map((code) => inviteHash(inviteOf(code))),
)
const rows = hashes.map((hash) => `('${hash}', unixepoch())`)
const statement = `INSERT INTO invites (hash, made) VALUES ${rows.join(', ')}`

function storeOnCloudflare(): void {
  const service = fileURLToPath(new URL('..', import.meta.url))
  const where = options.length > 0 ? options : ['--remote']
  const hasOwn = existsSync(join(service, OWN_SETTINGS))
  const settings = hasOwn ? ['--config', OWN_SETTINGS] : []
  const run = spawnSync(
    'node_modules/.bin/wrangler',
    [
      ...['d1', 'execute', 'gakufu-place', ...where, ...settings],
      ...['--command', statement],
    ],
    // Told that nobody is there to answer, wrangler asks nothing.
    { cwd: service, env: { ...process.env, CI: 'true' }, encoding: 'utf8' },
  )
  if (run.error) throw run.error
  if (run.status !== 0) {
    throw new Error(`No code was made. ${run.stdout}${run.stderr}`)
  }
}

const file = process.env.PLACE_DB
if (file) {
  const database = new DatabaseSync(file)
  database.exec(statement)
  database.close()
} else {
  storeOnCloudflare()
}
console.log('Each lets one new person in, once. They are not shown again.\n')
console.log(codes.join('\n'))
