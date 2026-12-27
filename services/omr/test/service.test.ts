import assert from 'node:assert/strict'
import fsPromises, {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { test, type TestContext } from 'node:test'
import { importMusicXml, readMxl } from '@gakufu/core'
import type { JobStatus, Layout } from '@gakufu/omr-client'
import { startTestService, TOKEN, type TestService } from './testService.ts'

const AUTHORIZED = { authorization: `Bearer ${TOKEN}` }

function call(
  service: TestService,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(service.url + path, { headers: AUTHORIZED, ...init })
}

// Uploads a PDF that tells the stand-in engine what to do.
async function start(service: TestService, content: string): Promise<string> {
  const response = await call(service, '/jobs', {
    method: 'POST',
    body: `%PDF-1.4 ${content}`,
  })
  assert.equal(response.status, 201)
  const { jobId } = await json<{ jobId: string }>(response)
  return jobId
}

async function json<T>(response: Response): Promise<T> {
  return JSON.parse(await response.text())
}

async function statusWhen(
  service: TestService,
  id: string,
  isReached: (status: JobStatus) => boolean,
): Promise<JobStatus> {
  for (;;) {
    const response = await call(service, `/jobs/${id}`)
    assert.equal(response.status, 200)
    const status = await json<JobStatus>(response)
    if (isReached(status)) return status
  }
}

const hasEnded = ({ state }: JobStatus) =>
  state === 'done' || state === 'failed'

async function assertError(
  response: Response,
  status: number,
  error: string,
): Promise<void> {
  assert.equal(response.status, status)
  assert.deepEqual(await response.json(), { error })
}

test('health names the engine and its version without a token', async (t) => {
  const service = await startTestService(t)
  const response = await call(service, '/health', { headers: {} })
  assert.deepEqual(await response.json(), {
    engine: 'Audiveris',
    version: '5.11.0',
  })
})

test('a missing or wrong token is refused', async (t) => {
  const service = await startTestService(t)
  const refused = 'The token is missing or wrong'
  const none = await call(service, '/jobs/any', { headers: {} })
  await assertError(none, 401, refused)
  const wrong = await call(service, '/jobs', {
    method: 'POST',
    body: '%PDF-',
    headers: { authorization: 'Bearer another token' },
  })
  await assertError(wrong, 401, refused)
  assert.deepEqual(await readdir(service.workDir), [])
})

test('nothing of a job is given or deleted without the token', async (t) => {
  const service = await startTestService(t)
  const id = await start(service, 'minuet')
  await statusWhen(service, id, hasEnded)
  const refused: Record<string, string>[] = [
    {},
    { authorization: 'Bearer another token' },
  ]
  for (const [method, path] of [
    ['GET', `/jobs/${id}`],
    ['GET', `/jobs/${id}/result`],
    ['GET', `/jobs/${id}/layout`],
    ['GET', `/jobs/${id}/pages/0`],
    ['DELETE', `/jobs/${id}`],
  ] as const) {
    for (const headers of refused) {
      const response = await call(service, path, { method, headers })
      await assertError(response, 401, 'The token is missing or wrong')
    }
  }
  assert.equal((await call(service, `/jobs/${id}/result`)).status, 200)
})

test('an upload the client gives up on leaves nothing behind', async (t) => {
  const service = await startTestService(t)
  const { hostname, port } = new URL(service.url)
  const upload = httpRequest({
    hostname,
    port,
    path: '/jobs',
    method: 'POST',
    headers: { ...AUTHORIZED, 'content-length': 1000 },
  })
  const closed = new Promise((resolve) => upload.on('close', resolve))
  upload.on('error', () => {})
  await new Promise((resolve) => upload.write('%PDF-1.4 minuet', resolve))
  upload.destroy()
  await closed
  const id = await start(service, 'minuet')
  await statusWhen(service, id, hasEnded)
  assert.deepEqual(await readdir(service.workDir), [`job-${id}`])
})

test('an upload that cannot be written leaves nothing behind', async (t) => {
  const service = await startTestService(t)
  const logged = t.mock.method(console, 'error', () => {})
  const full = new Error('ENOSPC: no space left on device')
  const write = t.mock.method(fsPromises, 'writeFile', () =>
    Promise.reject(full),
  )
  syncBuiltinESMExports()
  t.after(() => {
    write.mock.restore()
    syncBuiltinESMExports()
  })
  const response = await call(service, '/jobs', {
    method: 'POST',
    body: '%PDF-1.4 minuet',
  })
  await assertError(response, 500, 'The import service failed')
  assert.deepEqual(logged.mock.calls[0]?.arguments, [full])
  assert.deepEqual(await readdir(service.workDir), [])
})

test('a file that is no PDF or image is refused', async (t) => {
  const service = await startTestService(t)
  const response = await call(service, '/jobs', {
    method: 'POST',
    body: 'MThd, a MIDI file',
  })
  await assertError(
    response,
    415,
    'Only a PDF, PNG, JPEG, or TIFF can be imported',
  )
})

test('a file over the size limit is refused', async (t) => {
  const service = await startTestService(t, { OMR_MAX_UPLOAD_MB: '1' })
  const response = await call(service, '/jobs', {
    method: 'POST',
    body: '%PDF-'.padEnd(1_000_001),
  })
  await assertError(response, 413, 'The file is larger than 1 MB')
})

test('pages that are no page numbers are refused', async (t) => {
  const service = await startTestService(t)
  const response = await call(service, '/jobs?pages=-help', {
    method: 'POST',
    body: '%PDF-',
  })
  await assertError(response, 400, 'Write the pages like this: 2 4-6')
})

test('a finished job gives its score, layout, and page image', async (t) => {
  const service = await startTestService(t)
  const id = await start(service, 'minuet')
  const status = await statusWhen(service, id, hasEnded)
  assert.deepEqual(status, {
    state: 'done',
    pagesDone: 1,
    pages: 1,
    log: [
      'INFO  [] Book 1929 | Book reaching PAGE on sheets:[#1]',
      'INFO  [input#1] Book 2050 | End of Stub#1',
    ],
  })

  const result = await call(service, `/jobs/${id}/result`)
  const { score } = importMusicXml(
    readMxl(new Uint8Array(await result.arrayBuffer())),
    'minuet',
  )
  assert.equal(score.title, 'Minuet in A minor')
  assert.equal(score.measures.length, 30)

  const layout = await json<Layout>(await call(service, `/jobs/${id}/layout`))
  assert.equal(layout.pages.length, 1)
  const [page] = layout.pages
  assert.equal(page?.width, 2550)
  assert.equal(page?.height, 3299)
  assert.deepEqual(
    page?.measures.map(({ measure }) => measure),
    [...score.measures.keys()],
  )
  // The first measure, whose key the engine misread, and the last of the
  // first system and first of the second.
  assert.deepEqual(
    [page?.measures[0], page?.measures[8], page?.measures[9]],
    [
      {
        measure: 0,
        left: 300,
        top: 404,
        right: 539,
        bottom: 693,
        confidence: 0.07,
      },
      {
        measure: 8,
        left: 2196,
        top: 404,
        right: 2430,
        bottom: 693,
        confidence: 0.923,
      },
      {
        measure: 9,
        left: 118,
        top: 893,
        right: 415,
        bottom: 1202,
        confidence: 0.755,
      },
    ],
  )

  const image = await call(service, `/jobs/${id}/pages/0`)
  assert.equal(image.headers.get('content-type'), 'image/png')
  const png = Buffer.from(await image.arrayBuffer())
  // A PNG states its width and height at these places.
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2550, 3299])
  await assertError(
    await call(service, `/jobs/${id}/pages/1`),
    404,
    'There is no such page',
  )
})

test('a title page between music pages does not lose the music', async (t) => {
  const service = await startTestService(t)
  const id = await start(service, 'title page between')
  const status = await statusWhen(service, id, hasEnded)
  assert.equal(status.state, 'done')
  assert.equal(status.pages, 3)
  assert.equal(status.pagesDone, 3)

  const result = await call(service, `/jobs/${id}/result`)
  const { score } = importMusicXml(
    readMxl(new Uint8Array(await result.arrayBuffer())),
    'joined',
  )
  assert.equal(score.measures.length, 60)

  const layout = await json<Layout>(await call(service, `/jobs/${id}/layout`))
  assert.deepEqual(
    layout.pages.map(({ measures }) => [
      measures.length,
      measures[0]?.measure,
      measures.at(-1)?.measure,
    ]),
    [
      [30, 0, 29],
      [0, undefined, undefined],
      [30, 30, 59],
    ],
  )
})

test('a failed job says what is wrong with the file', async (t) => {
  const service = await startTestService(t)
  const damaged = await start(service, 'damaged')
  const { state, error } = await statusWhen(service, damaged, hasEnded)
  assert.equal(state, 'failed')
  assert.equal(
    error,
    'The file could not be opened. It may be damaged: save it again as a PDF and import that.',
  )
  const title = await start(service, 'title page alone')
  assert.equal(
    (await statusWhen(service, title, hasEnded)).error,
    'No music was found on the pages. They may be title pages or text, or too blurred for the engine to see staff lines.',
  )
  await assertError(
    await call(service, `/jobs/${title}/result`),
    409,
    'This import has no result yet',
  )
})

test('jobs run one at a time, and a cancelled one is stopped', async (t) => {
  const service = await startTestService(t)
  const slow = await start(service, 'slow')
  const next = await start(service, 'minuet')
  const { log } = await statusWhen(
    service,
    slow,
    (status) => status.log.length > 0,
  )
  const waiting = await statusWhen(service, next, () => true)
  assert.equal(waiting.state, 'queued')

  const cancelled = await call(service, `/jobs/${slow}`, { method: 'DELETE' })
  assert.equal(cancelled.status, 204)
  const pid = Number(log[0]?.split(' ').at(-1))
  await assertGone(pid)
  await assertError(
    await call(service, `/jobs/${slow}`),
    404,
    'This import no longer exists',
  )
  assert.equal((await statusWhen(service, next, hasEnded)).state, 'done')
})

// A killed process whose parent is gone too stays until it is reaped.
async function assertGone(pid: number): Promise<void> {
  assert.ok(pid > 0)
  const deadline = performance.now() + 5000
  while (performance.now() < deadline) {
    try {
      process.kill(pid, 0)
    } catch {
      return
    }
    await nextTurn()
  }
  assert.fail(`Process ${pid} still runs`)
}

test('an engine that hangs is stopped, and the next job runs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const service = await startTestService(t)
  const hung = await start(service, 'slow')
  const next = await start(service, 'minuet')
  const { log } = await statusWhen(
    service,
    hung,
    (status) => status.log.length > 0,
  )
  t.mock.timers.tick(30 * 60_000 - 1)
  assert.equal((await statusWhen(service, hung, () => true)).state, 'running')
  t.mock.timers.tick(1)
  const { state, error } = await statusWhen(service, hung, hasEnded)
  assert.equal(state, 'failed')
  assert.equal(
    error,
    'The engine was stopped after 30 minutes. Import fewer pages at a time, ' +
      'or a cleaner scan.',
  )
  await assertGone(Number(log[0]?.split(' ').at(-1)))
  assert.equal((await statusWhen(service, next, hasEnded)).state, 'done')
})

test('stopping the service kills a running engine', async (t) => {
  const service = await startTestService(t)
  const slow = await start(service, 'slow')
  const { log } = await statusWhen(
    service,
    slow,
    (status) => status.log.length > 0,
  )
  await service.stop()
  await assertGone(Number(log[0]?.split(' ').at(-1)))
  assert.deepEqual(await readdir(service.workDir), [])
})

test('a waiting job can be cancelled', async (t) => {
  const service = await startTestService(t)
  await start(service, 'slow')
  const waiting = await start(service, 'minuet')
  await call(service, `/jobs/${waiting}`, { method: 'DELETE' })
  assert.equal((await call(service, `/jobs/${waiting}`)).status, 404)
  assert.equal((await readdir(service.workDir)).length, 1)
})

test("deleting a job deletes its files, and no other job's", async (t) => {
  const service = await startTestService(t)
  const kept = await start(service, 'minuet')
  const deleted = await start(service, 'minuet')
  await statusWhen(service, deleted, hasEnded)
  await call(service, `/jobs/${deleted}`, { method: 'DELETE' })
  assert.deepEqual(await readdir(service.workDir), [`job-${kept}`])
})

test("a job's files are gone after the keep time", async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const service = await startTestService(t, { OMR_KEEP_MINUTES: '2' })
  const id = await start(service, 'minuet')
  await statusWhen(service, id, hasEnded)
  t.mock.timers.tick(2 * 60_000 - 1)
  assert.equal((await call(service, `/jobs/${id}`)).status, 200)
  t.mock.timers.tick(1)
  assert.equal((await call(service, `/jobs/${id}`)).status, 404)
  while ((await readdir(service.workDir)).length > 0) await nextTurn()
})

test("a restart deletes an earlier run's jobs and nothing else", async (t) => {
  const workDir = await temporaryFolder(t)
  await mkdir(join(workDir, 'job-6f1c1f0e-3b1a-4d52-9f5e-0c7b8a9d0e1f'))
  await mkdir(join(workDir, 'job-notes'))
  await startTestService(t, { OMR_WORK_DIR: workDir })
  assert.deepEqual(await readdir(workDir), ['job-notes'])
})

test('a job id that is a path reaches no file', async (t) => {
  const service = await startTestService(t)
  const outside = join(service.workDir, 'job-notes')
  await writeFile(outside, 'kept')
  for (const id of ['notes', '..%2Fjob-notes', '%2E%2E']) {
    await call(service, `/jobs/${id}`, { method: 'DELETE' })
    assert.equal((await call(service, `/jobs/${id}/result`)).status, 404)
  }
  assert.deepEqual(await readdir(service.workDir), ['job-notes'])
})

test('the web root is served, and nothing outside it', async (t) => {
  const folder = await temporaryFolder(t)
  const webRoot = join(folder, 'web')
  await mkdir(join(webRoot, 'assets'), { recursive: true })
  await writeFile(join(webRoot, 'index.html'), '<title>Gakufu</title>')
  await writeFile(join(webRoot, 'assets', 'app.js'), 'export {}')
  await writeFile(join(folder, 'secret.txt'), 'secret')
  await symlink(join(folder, 'secret.txt'), join(webRoot, 'link.txt'))
  const service = await startTestService(t, { OMR_WEB_ROOT: webRoot })

  const index = await rawGet(service, '/')
  assert.equal(index.type, 'text/html; charset=utf-8')
  assert.equal(index.body, '<title>Gakufu</title>')
  const script = await rawGet(service, '/assets/app.js')
  assert.equal(script.type, 'text/javascript; charset=utf-8')
  for (const path of [
    '/../secret.txt',
    '/..%2Fsecret.txt',
    '/assets/..%2F..%2Fsecret.txt',
    '/link.txt',
    '/assets',
    '/none.js',
    '/%00',
    '/%',
  ]) {
    assert.equal((await rawGet(service, path)).status, 404, path)
  }
})

test('only the allowed origin may call from another one', async (t) => {
  const origin = 'https://gakufu.example'
  const open = await startTestService(t, { OMR_ALLOWED_ORIGIN: origin })
  const preflight = await call(open, '/jobs', {
    method: 'OPTIONS',
    headers: { origin },
  })
  assert.equal(preflight.status, 204)
  const { headers } = preflight
  assert.equal(headers.get('access-control-allow-origin'), origin)
  assert.equal(headers.get('access-control-allow-methods'), 'GET, POST, DELETE')
  assert.equal(
    headers.get('access-control-allow-headers'),
    'authorization, content-type',
  )
  const refusal = await call(open, '/jobs/any', { headers: { origin } })
  assert.equal(refusal.headers.get('access-control-allow-origin'), origin)

  const closed = await startTestService(t)
  const none = await call(closed, '/health', { headers: { origin } })
  assert.equal(none.headers.get('access-control-allow-origin'), null)
})

async function temporaryFolder(t: TestContext): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-omr-'))
  t.after(() => rm(folder, { recursive: true }))
  return folder
}

// Asks for a path as it is written; `fetch` would resolve its `..` first.
function rawGet(
  service: TestService,
  path: string,
): Promise<{ status?: number; type?: string; body: string }> {
  return new Promise((resolve, reject) => {
    const { hostname, port } = new URL(service.url)
    httpRequest({ hostname, port, path }, async (response) => {
      const chunks: Uint8Array[] = []
      for await (const chunk of response) chunks.push(chunk)
      resolve({
        status: response.statusCode,
        type: response.headers['content-type'],
        body: Buffer.concat(chunks).toString(),
      })
    })
      .on('error', reject)
      .end()
  })
}
