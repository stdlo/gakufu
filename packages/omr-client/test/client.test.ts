import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { test, type TestContext } from 'node:test'
import {
  startTestService,
  TOKEN,
} from '../../../services/omr/test/testService.ts'
import { OmrClient, type JobStatus } from '../src/index.ts'

// A PDF that tells the service's stand-in engine what to do.
function pdf(content: string): Blob {
  return new Blob([`%PDF-1.4 ${content}`], { type: 'application/pdf' })
}

async function statusAtEnd(client: OmrClient, id: string): Promise<JobStatus> {
  let status = await client.status(id)
  while (status.state === 'queued' || status.state === 'running') {
    status = await client.status(id)
  }
  return status
}

test('an import from upload to deletion', async (t) => {
  const { url } = await startTestService(t)
  const client = new OmrClient(`${url}/`, TOKEN)
  assert.deepEqual(await client.health(), {
    engine: 'Audiveris',
    version: '5.11.0',
  })

  const id = await client.start(pdf('minuet'), '1 3-4')
  const status = await statusAtEnd(client, id)
  assert.equal(status.state, 'done')
  // An .mxl file is a zip, which starts with these letters.
  const score = await client.result(id)
  assert.equal(new TextDecoder().decode(score.slice(0, 2)), 'PK')
  const { pages } = await client.layout(id)
  assert.equal(pages[0]?.measures.length, 30)
  const image = await client.pageImage(id, 0)
  assert.equal(image.type, 'image/png')

  await client.cancel(id)
  await assert.rejects(client.status(id), {
    message: 'This import no longer exists',
  })
})

test("the service's own sentence explains a refused file", async (t) => {
  const { url } = await startTestService(t)
  await assert.rejects(new OmrClient(url, TOKEN).start(new Blob(['text'])), {
    message: 'Only a PDF, PNG, JPEG, or TIFF can be imported',
  })
})

test('a wrong token is told as such', async (t) => {
  const { url } = await startTestService(t)
  await assert.rejects(new OmrClient(url, 'wrong').start(pdf('minuet')), {
    message: 'The import service refused the token.',
  })
})

test('a service that is not there did not answer', async () => {
  const server = createServer()
  const url = await listen(server)
  server.close()
  await once(server, 'close')
  await assert.rejects(new OmrClient(url, TOKEN).health(), {
    message: 'The import service did not answer.',
  })
})

test("another server's pages are not taken for answers", async (t) => {
  const page = await startServer(t, 200, '<!doctype html>')
  await assert.rejects(new OmrClient(page, TOKEN).health(), {
    message: 'The import service sent an answer that is unreadable.',
  })
  const failure = await startServer(t, 502, '<!doctype html>')
  await assert.rejects(new OmrClient(failure, TOKEN).health(), {
    message: 'The import service failed (HTTP 502)',
  })
})

// Answers every request the same way, and resolves to its address.
async function startServer(
  t: TestContext,
  status: number,
  body: string,
): Promise<string> {
  const server = createServer((_, response) => {
    response.writeHead(status).end(body)
  })
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  return listen(server)
}

async function listen(server: Server): Promise<string> {
  server.listen(0)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address !== null && typeof address === 'object')
  return `http://127.0.0.1:${address.port}`
}
