// A place for a test, on each runtime it runs on.

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startPlace } from '../src/server.ts'
import { readSettings, type Environment } from '../src/settings.ts'

export type TestPlace = { address: string; stop: () => Promise<void> }

// The Node program, with its scores in memory, or in the SQLite file at
// `file`.
export async function startOnNode(
  env: Environment = {},
  file = ':memory:',
): Promise<TestPlace> {
  const place = await startPlace(readSettings(env), file, 0)
  return { address: `http://localhost:${place.port}`, stop: place.stop }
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

// The Worker, as `wrangler.toml` describes it, in Cloudflare's own local
// runtime with a D1 database in a folder of the test's, made by the same
// migrations a deployed one is given.
export async function startOnWorker(env: Environment = {}): Promise<TestPlace> {
  const state = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  await wrangler(
    [
      'd1',
      'migrations',
      'apply',
      'gakufu-place',
      '--local',
      '--persist-to',
      state,
    ],
    state,
  )
  const port = await freePort()
  const vars = Object.entries(env).flatMap(([name, value]) => [
    '--var',
    `${name}:${String(value)}`,
  ])
  const worker = spawn(
    WRANGLER,
    ['dev', '--port', String(port), '--persist-to', state, ...vars],
    {
      cwd: SERVICE,
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      stdio: 'ignore',
    },
  )
  const address = `http://localhost:${port}`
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
    if (answered) return { address, stop }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  await stop()
  throw new Error('The Worker did not start')
}
