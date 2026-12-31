// A place for a test, on each runtime it runs on.

import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { identityOf, newSecret, placeOf, type Identity } from '@gakufu/place'
import {
  authorization,
  conditionOf,
  inviteHash,
  inviteOf,
  newInvite,
  type Asked,
} from '@gakufu/place/protocol'
import { startPlace } from '../src/server.ts'
import { readSettings, type Environment } from '../src/settings.ts'

export type TestPlace = {
  address: string
  // An invite code of the place's that nobody has used, as a person has it.
  invite: () => Promise<string>
  // Someone who is in, and is an admin of it.
  admin: Identity
  stop: () => Promise<void>
}

// Lets a person in at a place: a new one, or the one given.
export async function someoneAt(
  place: TestPlace,
  person?: Identity,
): Promise<Identity> {
  const identity = person ?? (await identityOf(newSecret()))
  const code = inviteOf(await place.invite())
  await placeOf(place.address, identity).makeKnown(code)
  return identity
}

// Asks a place with a request signed as `identity`, as written here and not
// as the client would write it: a new score's, unless `sent` gives other
// headers. `signedAs` changes what is signed from what is sent.
export async function askSigned(
  { address }: TestPlace,
  identity: Identity,
  method: string,
  path: string,
  options: {
    body?: Uint8Array<ArrayBuffer>
    sent?: Record<string, string>
    signedAs?: Partial<Asked>
    at?: number
  } = {},
): Promise<Response> {
  const { body = new Uint8Array() } = options
  const sent = options.sent ?? { 'If-None-Match': '*' }
  const asked = {
    address,
    method,
    path,
    condition: conditionOf(new Headers(sent)),
    body,
    ...options.signedAs,
  }
  const at = options.at ?? Math.floor(Date.now() / 1000)
  return fetch(address + path, {
    method,
    headers: {
      ...sent,
      Authorization: await authorization(identity, asked, at),
    },
    body: method === 'GET' ? undefined : body,
  })
}

export const newFolder = () => mkdtemp(join(tmpdir(), 'gakufu-place-'))

// The statement that lets a person in, without a code.
export const letIn = (key: string) =>
  `INSERT INTO owners (key, first_seen) VALUES ('${key}', unixepoch())
   ON CONFLICT DO NOTHING`

// The Node program, with its scores in a SQLite file and its files in a
// folder, which go when it stops, or in those at `file` and `files`. Given
// `file` alone it keeps no files.
export async function startOnNode(
  env: Environment = {},
  file?: string,
  files?: string,
): Promise<TestPlace> {
  const folder = file === undefined ? await newFolder() : undefined
  const path = file ?? join(folder ?? '', 'place.sqlite')
  const place = await startPlace(
    readSettings(env),
    path,
    0,
    files ?? (folder && join(folder, 'files')),
  )
  const database = new DatabaseSync(path)
  const admin = await identityOf(newSecret())
  database.exec(letIn(admin.key))
  database
    .prepare('UPDATE owners SET is_admin = 1 WHERE key = ?')
    .run(admin.key)
  return {
    admin,
    address: `http://localhost:${place.port}`,
    async invite() {
      const code = newInvite()
      database
        .prepare('INSERT INTO invites (hash, made) VALUES (?, 0)')
        .run(await inviteHash(inviteOf(code)))
      return code
    },
    async stop() {
      database.close()
      await place.stop()
      if (folder) await rm(folder, { recursive: true })
    },
  }
}

// Runs the command that marks an admin, and gives what it says.
export async function markAdmin(
  args: string[],
  env: Record<string, string> = {},
): Promise<string> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(SERVICE, 'src/admin.ts'), ...args],
    { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env } },
  )
  return stdout
}

// The codes a run of the command that makes them shows, given what comes
// after its name, for the place the settings name.
export async function madeInvites(
  args: string[],
  env: Record<string, string> = {},
): Promise<string[]> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(SERVICE, 'src/invite.ts'), ...args],
    { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env } },
  )
  return stdout.match(/^\w{4}(-\w{4}){3}$/gm) ?? []
}

const SERVICE = fileURLToPath(new URL('..', import.meta.url))
const WRANGLER = join(SERVICE, 'node_modules/.bin/wrangler')

async function freePort(): Promise<number> {
  const server = createServer().listen(0)
  await once(server, 'listening')
  const bound = server.address()
  server.close()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  return bound.port
}

async function wrangler(args: string[], state: string): Promise<void> {
  const run = spawn(WRANGLER, args, {
    cwd: SERVICE,
    env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let said = ''
  run.stdout.on('data', (chunk) => (said += chunk))
  run.stderr.on('data', (chunk) => (said += chunk))
  const [code] = await once(run, 'exit')
  if (code !== 0) throw new Error(`wrangler ${args[0]} in ${state}: ${said}`)
}

// Makes the tables of a local D1 database in the folder `state`, by the
// migrations a deployed one is given.
function migrate(state: string, more: string[] = []): Promise<void> {
  const args = ['d1', 'migrations', 'apply', 'gakufu-place']
  return wrangler([...args, '--local', '--persist-to', state, ...more], state)
}

// The Worker, as `wrangler.toml` describes it, in Cloudflare's own local
// runtime with a D1 database in a folder of the test's, made by the same
// migrations a deployed one is given.
// Given a folder, it goes on with the database there.
export async function startOnWorker(
  env: Environment = {},
  folder?: string,
): Promise<TestPlace> {
  const state = folder ?? (await newFolder())
  await migrate(state)
  // Made before it starts, which is what then has the database.
  const invites = await madeInvites(['40', '--local', '--persist-to', state])
  const admin = await identityOf(newSecret())
  const local = ['--local', '--persist-to', state]
  const letAdminIn = ['--command', letIn(admin.key)]
  await wrangler(
    ['d1', 'execute', 'gakufu-place', ...local, ...letAdminIn],
    state,
  )
  await markAdmin([admin.key, ...local])
  const port = await freePort()
  const vars = Object.entries(env).flatMap(([name, value]) => [
    '--var',
    `${name}:${String(value)}`,
  ])
  const worker = spawn(
    WRANGLER,
    [
      'dev',
      '--port',
      String(port),
      // Left to itself, each Worker started at the same moment as another
      // takes the same one.
      '--inspector-port',
      String(await freePort()),
      '--persist-to',
      state,
      ...vars,
    ],
    {
      cwd: SERVICE,
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  let said = ''
  worker.stdout.on('data', (chunk) => (said += chunk))
  worker.stderr.on('data', (chunk) => (said += chunk))
  const address = `http://localhost:${port}`
  const invite = async () => {
    const code = invites.pop()
    if (!code) throw new Error('No invite code is left')
    return code
  }
  const stop = async () => {
    worker.kill()
    if (worker.exitCode === null) await once(worker, 'exit')
    await rm(state, { recursive: true })
  }
  for (let tries = 0; tries < 300; tries += 1) {
    if (worker.exitCode !== null) break
    const answered = await fetch(`${address}/v1/place`).then(
      (response) => response.ok,
      () => false,
    )
    if (answered) return { address, invite, admin, stop }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  await stop()
  throw new Error(`The Worker did not start: ${said}`)
}

const MIGRATIONS = join(SERVICE, 'migrations')
const FIRST = '0001_library.sql'

// The statements that make the tables of a place as they were after so many
// migrations.
export async function madeUpTo(version: number): Promise<string> {
  const files = (await readdir(MIGRATIONS)).toSorted().slice(0, version)
  const statements = await Promise.all(
    files.map((file) => readFile(join(MIGRATIONS, file), 'utf8')),
  )
  return statements.join('\n')
}

// The first migration, and what a place from before there were invite codes
// then held of the person with that key: one score, and their secret
// wrapped by a passkey.
async function oldPlace(key: string): Promise<string> {
  return `${await madeUpTo(1)}
    INSERT INTO owners (key, first_seen) VALUES ('${key}', 0);
    INSERT INTO library (owner, id, rev, seq, body, written)
      VALUES ('${key}', 'a', 1, 1, X'07', 0);
    INSERT INTO passkeys (id, owner, wrapped, written)
      VALUES ('a passkey', '${key}', X'07', 0);`
}

// Such a place, brought up to date as it starts, in the SQLite file at
// `file`.
export async function startOldOnNode(
  key: string,
  file: string,
): Promise<TestPlace> {
  const database = new DatabaseSync(file)
  database.exec(await oldPlace(key))
  database.exec('PRAGMA user_version = 1')
  database.close()
  return startOnNode({}, file)
}

// Such a place on the Worker, brought up to date before it starts.
export async function startOldOnWorker(key: string): Promise<TestPlace> {
  const state = await newFolder()
  // The same description of the Worker, with the first migration alone.
  const config = join(state, 'old', 'wrangler.toml')
  const migrations = join(state, 'old', 'migrations')
  await mkdir(migrations, { recursive: true })
  await cp(join(SERVICE, 'wrangler.toml'), config)
  await writeFile(join(migrations, FIRST), await oldPlace(key))
  await migrate(state, ['--config', config])
  return startOnWorker({}, state)
}
