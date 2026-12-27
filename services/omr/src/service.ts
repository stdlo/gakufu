// The HTTP side of the import service.

import { createHash, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { Health } from '@gakufu/omr-client'
import { readSheetImage } from '@gakufu/omr-file'
import { readEngineVersion } from './engine.ts'
import { fileKind } from './fileKind.ts'
import { Jobs } from './jobs.ts'
import type { Recognition } from './recognize.ts'
import type { Settings } from './settings.ts'
import { readWebFile } from './webRoot.ts'

// A request the service refuses, with a sentence for the user.
class Refusal extends Error {
  readonly status: number

  constructor(status: number, sentence: string) {
    super(sentence)
    this.status = status
  }
}

export type Service = { port: number; stop: () => Promise<void> }

export async function startService(settings: Settings): Promise<Service> {
  const health: Health = {
    engine: 'Audiveris',
    version: await readEngineVersion(settings.engine),
  }
  const jobs = await Jobs.open(settings)
  const server = createServer((request, response) => {
    answer(settings, health, jobs, request, response).catch((error) =>
      answerError(response, error),
    )
  })
  server.listen(settings.port)
  await once(server, 'listening')
  return {
    port: listeningPort(server),
    stop: async () => {
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
      await jobs.deleteAll()
    },
  }
}

function listeningPort(server: Server): number {
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('The service does not listen on a port')
  }
  return address.port
}

async function answer(
  settings: Settings,
  health: Health,
  jobs: Jobs,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const url = URL.parse(request.url ?? '/', 'http://service')
  if (!url) throw new Refusal(400, 'The address is not valid')

  if (settings.allowedOrigin) {
    allowOrigin(settings.allowedOrigin, response)
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end()
      return
    }
  }
  if (url.pathname === '/health' && request.method === 'GET') {
    sendJson(response, 200, health)
    return
  }
  if (url.pathname === '/jobs' || url.pathname.startsWith('/jobs/')) {
    checkToken(settings.token, request)
    await answerJobs(settings, jobs, request, url, response)
    return
  }
  await answerWebFile(settings, request, url, response)
}

function allowOrigin(origin: string, response: ServerResponse): void {
  response.setHeader('access-control-allow-origin', origin)
  response.setHeader('access-control-allow-methods', 'GET, POST, DELETE')
  response.setHeader(
    'access-control-allow-headers',
    'authorization, content-type',
  )
  response.setHeader('vary', 'origin')
}

function checkToken(token: string, request: IncomingMessage): void {
  // Digests have one length, which the constant-time comparison needs, and
  // so give away nothing about the token's.
  const digest = (text: string) => createHash('sha256').update(text).digest()
  const sent = request.headers.authorization ?? ''
  if (!timingSafeEqual(digest(sent), digest(`Bearer ${token}`))) {
    throw new Refusal(401, 'The token is missing or wrong')
  }
}

async function answerJobs(
  settings: Settings,
  jobs: Jobs,
  request: IncomingMessage,
  url: URL,
  response: ServerResponse,
): Promise<void> {
  const [id, part, page, ...rest] = url.pathname.split('/').slice(2)
  if (!id) {
    if (request.method !== 'POST') throw noSuchAddress()
    const jobId = await startJob(settings, jobs, request, url)
    sendJson(response, 201, { jobId })
    return
  }
  if (rest.length > 0) throw noSuchAddress()
  if (request.method === 'DELETE' && part === undefined) {
    await jobs.delete(id)
    response.writeHead(204).end()
    return
  }
  if (request.method !== 'GET') throw noSuchAddress()

  const status = jobs.status(id)
  if (!status) throw new Refusal(404, 'This import no longer exists')
  if (part === undefined) {
    sendJson(response, 200, status)
    return
  }
  const recognition = jobs.recognition(id)
  if (!recognition) throw new Refusal(409, 'This import has no result yet')
  if (part === 'result' && page === undefined) {
    const score = await readFile(recognition.scoreFile)
    send(response, 'application/vnd.recordare.musicxml', score)
  } else if (part === 'layout' && page === undefined) {
    sendJson(response, 200, recognition.layout)
  } else if (part === 'pages' && page !== undefined) {
    send(response, 'image/png', await readPageImage(recognition, page))
  } else {
    throw noSuchAddress()
  }
}

async function startJob(
  settings: Settings,
  jobs: Jobs,
  request: IncomingMessage,
  url: URL,
): Promise<string> {
  const pages = url.searchParams.get('pages')?.trim() || undefined
  // Only this form reaches the engine's command line.
  if (pages && !/^\d{1,4}(-\d{1,4})?( \d{1,4}(-\d{1,4})?)*$/.test(pages)) {
    throw new Refusal(400, 'Write the pages like this: 2 4-6')
  }
  const content = await readBody(request, settings.maxUploadMb)
  const kind = fileKind(content)
  if (!kind) {
    throw new Refusal(415, 'Only a PDF, PNG, JPEG, or TIFF can be imported')
  }
  return jobs.start({ content, kind, pages })
}

async function readBody(
  request: IncomingMessage,
  maxMb: number,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    // The rest is still read, and dropped: a browser reports a connection
    // closed mid-upload as no answer at all, not as this refusal.
    if (size <= maxMb * 1_000_000) chunks.push(chunk)
    else chunks.length = 0
  }
  if (size > maxMb * 1_000_000) {
    throw new Refusal(413, `The file is larger than ${maxMb} MB`)
  }
  return Buffer.concat(chunks)
}

async function readPageImage(
  { projectFile, sheets }: Recognition,
  page: string,
): Promise<Uint8Array> {
  const sheet = /^\d+$/.test(page) ? sheets[Number(page)] : undefined
  if (sheet === undefined) throw new Refusal(404, 'There is no such page')
  return readSheetImage(await readFile(projectFile), sheet)
}

async function answerWebFile(
  { webRoot }: Settings,
  request: IncomingMessage,
  url: URL,
  response: ServerResponse,
): Promise<void> {
  const reads = request.method === 'GET' || request.method === 'HEAD'
  const file =
    webRoot && reads ? await readWebFile(webRoot, url.pathname) : undefined
  if (!file) throw noSuchAddress()
  send(response, file.type, file.content)
}

function noSuchAddress(): Refusal {
  return new Refusal(404, 'There is nothing at this address')
}

function answerError(response: ServerResponse, error: unknown): void {
  // An upload the client gave up on has nobody left to answer.
  if (response.destroyed) return
  if (error instanceof Refusal) {
    sendJson(response, error.status, { error: error.message })
    return
  }
  console.error(error)
  sendJson(response, 500, { error: 'The import service failed' })
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: object,
): void {
  response
    .writeHead(status, { 'content-type': 'application/json' })
    .end(JSON.stringify(body))
}

function send(
  response: ServerResponse,
  type: string,
  content: Uint8Array,
): void {
  response
    .writeHead(200, {
      'content-type': type,
      'content-length': content.length,
    })
    .end(content)
}
