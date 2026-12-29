// What a place does, proved the same on both runtimes it runs on: the Node
// program over SQLite, and the Worker over D1 in Cloudflare's local runtime.

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import {
  authorization,
  identityOf,
  MovedOn,
  newSecret,
  PlaceError,
  placeOf,
  readWrapped,
  type Identity,
} from '@gakufu/place'
import { startOnNode, startOnWorker, type TestPlace } from './testPlace.ts'

// Small enough for a test to reach each limit.
const SETTINGS = {
  PLACE_NAME: 'A test place',
  PLACE_CONTACT: 'whoever runs it',
  PLACE_MOST_KEYS: '10',
  PLACE_MOST_SCORES: '4',
  PLACE_SCORE_BYTES: '2000',
  PLACE_KEY_BYTES: '5000',
}

const bytes = (...values: number[]) => Uint8Array.from(values)
const someone = async () => identityOf(newSecret())

for (const [runtime, start] of [
  ['Node with SQLite', startOnNode],
  ['a Worker with D1', startOnWorker],
] as const) {
  describe(`a place on ${runtime}`, () => {
    let place: TestPlace
    before(async () => {
      place = await start(SETTINGS)
    })
    after(() => place.stop())

    // A request signed as `identity`, as written here and not as the
    // client would write it.
    async function signed(
      identity: Identity,
      method: string,
      path: string,
      options: {
        body?: Uint8Array<ArrayBuffer>
        signedPath?: string
        at?: number
      } = {},
    ): Promise<Response> {
      const { body = new Uint8Array(), signedPath = path } = options
      const at = options.at ?? Math.floor(Date.now() / 1000)
      return fetch(place.address + path, {
        method,
        headers: {
          Authorization: await authorization(
            identity,
            method,
            signedPath,
            body,
            at,
          ),
          'If-None-Match': '*',
        },
        body: method === 'GET' ? undefined : body,
      })
    }

    test('says what it is and what it takes to a page of any site', async () => {
      const asked = await fetch(`${place.address}/v1/place`)
      assert.deepEqual(await asked.json(), {
        protocol: 'gakufu-1',
        name: 'A test place',
        publishing: 'off',
        limits: { scores: 4, scoreBytes: 2000, bytes: 5000 },
        contact: 'whoever runs it',
      })
      const preflight = await fetch(`${place.address}/v1/library/a`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://stdlo.github.io',
          'Access-Control-Request-Method': 'PUT',
          'Access-Control-Request-Headers': 'authorization,if-match',
        },
      })
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*')
    })

    test('keeps a score for the key that signed it, and gives it to no other key and to no request that is not signed', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.write('a score', bytes(1, 2, 3), undefined, false)
      assert.deepEqual(await hers.read('a score'), {
        rev: 1,
        isDeleted: false,
        body: bytes(1, 2, 3),
      })
      assert.deepEqual(await hers.changes(0), {
        changes: [{ id: 'a score', rev: 1, seq: 1, deleted: false }],
        seq: 1,
      })

      const stranger = placeOf(place.address, await someone())
      assert.equal(await stranger.read('a score'), undefined)
      assert.deepEqual(await stranger.changes(0), { changes: [], seq: 0 })
      const unsigned = await fetch(`${place.address}/v1/library/a%20score`)
      assert.equal(unsigned.status, 401)
    })

    test('refuses a write that names a revision the score is no longer at, and keeps what the first writer stored', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.write('a', bytes(1), undefined, false)
      await hers.write('a', bytes(2), 1, false)
      await assert.rejects(hers.write('a', bytes(3), 1, false), MovedOn)
      await assert.rejects(hers.write('a', bytes(4), undefined, false), MovedOn)
      assert.deepEqual(await hers.read('a'), {
        rev: 2,
        isDeleted: false,
        body: bytes(2),
      })
    })

    test('a deletion is a revision that holds its sealed word, and a later write puts the score back', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.write('a', bytes(1), undefined, false)
      await hers.write('a', bytes(9, 9), 1, true)
      assert.deepEqual(await hers.read('a'), {
        rev: 2,
        isDeleted: true,
        body: bytes(9, 9),
      })
      assert.deepEqual(await hers.changes(1), {
        changes: [{ id: 'a', rev: 2, seq: 2, deleted: true }],
        seq: 2,
      })
      await hers.write('a', bytes(5), 2, false)
      assert.deepEqual(await hers.read('a'), {
        rev: 3,
        isDeleted: false,
        body: bytes(5),
      })
    })

    test('keeps what a score held before each of its last ten writes, and nothing older', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      await hers.write('a', bytes(1), undefined, false)
      for (let rev = 1; rev <= 11; rev += 1) {
        await hers.write('a', bytes(rev + 1), rev, false)
      }
      const second = await signed(identity, 'GET', '/v1/library/a?rev=2')
      assert.equal(second.status, 200)
      assert.equal(second.headers.get('ETag'), '"2"')
      assert.deepEqual(new Uint8Array(await second.arrayBuffer()), bytes(2))
      const first = await signed(identity, 'GET', '/v1/library/a?rev=1')
      assert.equal(first.status, 404)
    })

    test('refuses a request signed too long ago, signed for another address, or whose body is not the one signed', async () => {
      const identity = await someone()
      const body = bytes(1)
      const now = Math.floor(Date.now() / 1000)
      const old = await signed(identity, 'PUT', '/v1/library/a', {
        body,
        at: now - 301,
      })
      assert.equal(old.status, 401)
      const elsewhere = await signed(identity, 'PUT', '/v1/library/a', {
        body,
        signedPath: '/v1/library/b',
      })
      assert.equal(elsewhere.status, 401)
      const changed = await fetch(`${place.address}/v1/library/a`, {
        method: 'PUT',
        headers: {
          Authorization: await authorization(
            identity,
            'PUT',
            '/v1/library/a',
            body,
            now,
          ),
          'If-None-Match': '*',
        },
        body: bytes(2),
      })
      assert.equal(changed.status, 401)
      assert.equal(await placeOf(place.address, identity).read('a'), undefined)
    })

    test('refuses a score larger than it takes, and a write past the room one key has', async () => {
      const hers = placeOf(place.address, await someone())
      await assert.rejects(
        hers.write('large', new Uint8Array(2001), undefined, false),
        (error) => error instanceof PlaceError && error.status === 413,
      )
      for (const id of ['a', 'b', 'c']) {
        await hers.write(id, new Uint8Array(1500), undefined, false)
      }
      await assert.rejects(
        hers.write('a', new Uint8Array(1500), 1, false),
        (error) => error instanceof PlaceError && error.status === 507,
      )
      // A deletion is taken all the same, and makes room.
      await hers.write('b', bytes(0), 1, true)
      await hers.write('a', new Uint8Array(1500), 1, false)
    })

    test('refuses one score more than one key may have', async () => {
      const hers = placeOf(place.address, await someone())
      for (const id of ['a', 'b', 'c', 'd']) {
        await hers.write(id, bytes(1), undefined, false)
      }
      await assert.rejects(
        hers.write('e', bytes(1), undefined, false),
        (error) => error instanceof PlaceError && error.status === 507,
      )
    })

    test('holds a passkey’s wrapped secret for whoever names it, and lets only the key that stored it replace it', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.keepWrapped('a-passkey', bytes(7, 7, 7))
      assert.deepEqual(
        await readWrapped(place.address, 'a-passkey'),
        bytes(7, 7, 7),
      )
      assert.equal(await readWrapped(place.address, 'another'), undefined)

      const stranger = placeOf(place.address, await someone())
      await assert.rejects(
        stranger.keepWrapped('a-passkey', bytes(6)),
        (error) => error instanceof PlaceError && error.status === 403,
      )
      await hers.keepWrapped('a-passkey', bytes(8))
      assert.deepEqual(await readWrapped(place.address, 'a-passkey'), bytes(8))
    })

    // Last, since it leaves the place with no room for another key.
    test('takes no more keys than it is set to, and still serves those it has', async () => {
      const last = placeOf(place.address, await someone())
      await last.write('a', bytes(1), undefined, false)
      await placeOf(place.address, await someone()).write(
        'a',
        bytes(1),
        undefined,
        false,
      )
      const oneMore = placeOf(place.address, await someone())
      await assert.rejects(
        oneMore.write('a', bytes(1), undefined, false),
        (error) => error instanceof PlaceError && error.status === 403,
      )
      await last.write('a', bytes(2), 1, false)
    })
  })
}
