// What the app makes of a place's answers, against small servers that
// answer as no place keeping to the protocol would.

import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import { test, type TestContext } from 'node:test'
import {
  AddressError,
  checkPlace,
  filesOf,
  identityOf,
  newSecret,
  OtherProtocol,
  PlaceError,
  PlaceLies,
  placeOf,
  roomAt,
} from '../src/index.ts'

// A server that answers every request with `answer`, until the test ends.
async function answering(
  t: TestContext,
  answer: (response: ServerResponse, address: string) => void,
): Promise<{ address: string; asked: () => number }> {
  let asked = 0
  let address = ''
  const server = createServer((_, response) => {
    asked += 1
    answer(response, address)
  }).listen(0)
  await once(server, 'listening')
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  address = `http://localhost:${bound.port}`
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return { address, asked: () => asked }
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

const isNotReached = (error: unknown) =>
  error instanceof PlaceError && error.status === undefined

test('an answer that sends the app on to another address is not followed, and the place counts as not reached', async (t) => {
  const other = await answering(t, (response) => json(response, 200, {}))
  const place = await answering(t, (response) => {
    response.writeHead(307, { Location: `${other.address}/v1/library` }).end()
  })
  const hers = placeOf(place.address, await identityOf(newSecret()))
  await assert.rejects(
    hers.write('a', Uint8Array.from([1]), undefined, false),
    isNotReached,
  )
  await assert.rejects(checkPlace(place.address), isNotReached)
  assert.equal(other.asked(), 0)
})

test(
  'a place that never answers counts as not reached once its time is up',
  { timeout: 10_000 },
  async (t) => {
    const place = await answering(t, () => undefined)
    t.mock.method(AbortSignal, 'timeout', () =>
      AbortSignal.abort(new DOMException('Its time is up', 'TimeoutError')),
    )
    const hers = placeOf(place.address, await identityOf(newSecret()))
    await assert.rejects(hers.changes(0), isNotReached)
    await assert.rejects(checkPlace(place.address), isNotReached)
  },
)

test('nothing more is asked of a place once the asking is stopped, and what was being asked ends with the reason given', async (t) => {
  const stop = new AbortController()
  const place = await answering(t, () => stop.abort(new Error('Left')))
  const hers = placeOf(
    place.address,
    await identityOf(newSecret()),
    stop.signal,
  )
  await assert.rejects(hers.changes(0), { message: 'Left' })
  await assert.rejects(hers.read('a'), { message: 'Left' })
  assert.equal(place.asked(), 1)
})

test('a place that answers what is not a list of changes, or gives a score no revision, is found out', async (t) => {
  for (const said of ['hello', { seq: 3 }, { seq: 1, changes: [{ id: 7 }] }]) {
    const place = await answering(t, (response) => json(response, 200, said))
    const hers = placeOf(place.address, await identityOf(newSecret()))
    await assert.rejects(hers.changes(0), PlaceLies)
    await assert.rejects(hers.read('a'), PlaceLies)
  }
})

test('a place that speaks another version of the protocol is told from one that is no place, in its description and in a refusal', async (t) => {
  const described = (protocol: number) => (response: ServerResponse) =>
    json(response, 200, { protocol })
  const later = await answering(t, described(2))
  await assert.rejects(
    checkPlace(later.address),
    (error) => error instanceof OtherProtocol && error.isLater,
  )
  const earlier = await answering(t, described(0))
  await assert.rejects(
    checkPlace(earlier.address),
    (error) => error instanceof OtherProtocol && !error.isLater,
  )
  const noPlace = await answering(t, (response) => json(response, 200, {}))
  await assert.rejects(
    checkPlace(noPlace.address),
    (error) => error instanceof PlaceError && error.status === 200,
  )

  const refusing = await answering(t, (response) =>
    json(response, 401, { error: 'Not signed', protocol: 2 }),
  )
  const hers = placeOf(refusing.address, await identityOf(newSecret()))
  await assert.rejects(
    hers.changes(0),
    (error) => error instanceof OtherProtocol && error.isLater,
  )
})

test('a place that takes itself to be at another address than the one asked is not used', async (t) => {
  const place = await answering(t, (response) =>
    json(response, 200, {
      protocol: 1,
      address: 'https://another.example',
    }),
  )
  await assert.rejects(checkPlace(place.address), AddressError)
})

test('a place from before it kept files says nothing of a person’s room, and a file for it is refused for that reason', async (t) => {
  const place = await answering(t, (response) =>
    response.writeHead(404).end('Not found'),
  )
  const person = await identityOf(newSecret())
  assert.equal(await roomAt(place.address, person), undefined)
  await assert.rejects(
    filesOf(place.address, person).put(new Blob(['a page'])),
    (error) => error instanceof PlaceError && error.reason === 'noFiles',
  )
})
