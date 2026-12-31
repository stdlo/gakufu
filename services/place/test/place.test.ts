// What a place does, proved the same on both runtimes it runs on: the Node
// program over SQLite, and the Worker over D1 in Cloudflare's local runtime.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, describe, test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkInvite,
  identityOf,
  inviteOf,
  newSecret,
  PlaceError,
  placeOf,
  roomAt,
  type Identity,
} from '@gakufu/place'
import type { Asked, Reason } from '@gakufu/place/protocol'
import { MovedOn, takeHandover } from '../../../packages/place/src/client.ts'
import type { Value } from '../src/database.ts'
import { createPlace } from '../src/place.ts'
import { readSettings } from '../src/settings.ts'
import worker from '../src/worker.ts'
import {
  askSigned,
  madeInvites,
  someoneAt,
  letIn,
  madeUpTo,
  startOldOnNode,
  startOldOnWorker,
  startOnNode,
  startOnWorker,
  type TestPlace,
} from './testPlace.ts'

// Small enough for a test to reach each limit, and with a sender's address
// in a header, where a test can write it.
const SETTINGS = {
  PLACE_MOST_SCORES: '4',
  PLACE_SCORE_BYTES: '2000',
  PLACE_KEY_BYTES: '5000',
  PLACE_BEHIND_PROXY: 'yes',
}

const bytes = (...values: number[]) => Uint8Array.from(values)
// A person the place does not know.
const stranger = async () => identityOf(newSecret())

// The id the store of the place at `address` made for itself.
async function storeOf(address: string): Promise<string> {
  const { store } = await placeOf(address, await stranger()).changes(0)
  return store
}

const refusedFor = (reason: Reason) => (error: unknown) =>
  error instanceof PlaceError && error.reason === reason

const WRONG = 'WRONGWRONGWRONG0'

// Tries an invite code as a request that has these headers, and gives why
// it was refused, or nothing where it is good.
async function tryCode(
  address: string,
  code: string,
  headers: Record<string, string>,
): Promise<Reason | undefined> {
  const answered = await fetch(`${address}/v1/invite`, {
    method: 'POST',
    headers,
    body: code,
  })
  return answered.ok ? undefined : (await answered.json()).reason
}

// Tries wrong codes until the place looks at no more. A minute may end while
// they are tried, so it gives up only past twice as many as one takes.
async function tryTooMany(
  address: string,
  headers: Record<string, string>,
): Promise<void> {
  for (let tried = 0; tried < 41; tried += 1) {
    const reason = await tryCode(address, WRONG, headers)
    if (reason === 'tooManyTries') return
    assert.equal(reason, 'wrongInvite')
  }
  assert.fail('Every code was looked at')
}

for (const [runtime, start, addressHeader] of [
  ['Node with SQLite', startOnNode, 'X-Forwarded-For'],
  ['a Worker with D1', startOnWorker, 'CF-Connecting-IP'],
] as const) {
  describe(`a place on ${runtime}`, () => {
    let place: TestPlace
    // The id the place's store made for itself.
    let store: string
    before(async () => {
      place = await start(SETTINGS)
      store = await storeOf(place.address)
    })
    after(() => place.stop())
    const someone = () => someoneAt(place)

    const signed = (
      identity: Identity,
      method: string,
      path: string,
      options?: Parameters<typeof askSigned>[4],
    ) => askSigned(place, identity, method, path, options)

    test('says what it is and what it takes to a page of any site', async () => {
      const asked = await fetch(`${place.address}/v1/place`)
      assert.deepEqual(await asked.json(), {
        protocol: 1,
        address: place.address,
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
      assert.match(store, /^[0-9a-f]{32}$/)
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
        store,
        known: true,
        features: {},
      })

      const other = placeOf(place.address, await stranger())
      assert.equal(await other.read('a score'), undefined)
      assert.deepEqual(await other.changes(0), {
        changes: [],
        seq: 0,
        store,
        known: false,
      })
      // The number of her last change, whatever number is asked from.
      assert.equal((await hers.changes(7)).seq, 1)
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
        store,
        known: true,
        features: {},
      })
      await hers.write('a', bytes(5), 2, false)
      assert.deepEqual(await hers.read('a'), {
        rev: 3,
        isDeleted: false,
        body: bytes(5),
      })
      // Two devices' changes are joined from the version before them, and there
      // is nothing in a deletion to join them from.
      assert.equal(await hers.read('a', 2), undefined)
    })

    test('keeps what a score held before each of its last ten writes, and nothing older', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      await hers.write('a', bytes(1), undefined, false)
      for (let rev = 1; rev <= 11; rev += 1) {
        await hers.write('a', new Uint8Array(rev + 1).fill(rev + 1), rev, false)
      }
      assert.deepEqual(await hers.read('a', 2), {
        rev: 2,
        isDeleted: false,
        body: bytes(2, 2),
      })
      assert.equal((await hers.read('a', 11))?.body.length, 11)
      assert.equal(await hers.read('a', 1), undefined)
      // Itself, of 12 bytes, and the ten before it, of 2 to 11.
      const room = await roomAt(place.address, identity)
      assert.equal(room?.scores.used, 77)
    })

    test('keeps nothing of what was written on a page before its last write, however often that was', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      await hers.write('marks.b.1', new Uint8Array(100), undefined, false)
      for (let rev = 1; rev <= 20; rev += 1) {
        await hers.write('marks.b.1', new Uint8Array(100), rev, false)
      }
      assert.equal(await hers.read('marks.b.1', 20), undefined)
      const room = await roomAt(place.address, identity)
      assert.equal(room?.scores.used, 100)
    })

    test('refuses a request signed for another path, another place, another condition, or another body, and stores nothing', async () => {
      const identity = await someone()
      const body = bytes(1)
      const signedAs: Partial<Asked>[] = [
        { path: '/v1/library/b' },
        { address: 'https://another.example' },
        { condition: '3' },
        { body: bytes(2) },
        { method: 'DELETE' },
      ]
      for (const other of signedAs) {
        const answered = await signed(identity, 'PUT', '/v1/library/a', {
          body,
          signedAs: other,
        })
        assert.equal(answered.status, 401)
        assert.deepEqual(await answered.json(), {
          error: 'Not signed for this request, here and now',
          protocol: 1,
        })
      }
      assert.equal(await placeOf(place.address, identity).read('a'), undefined)
    })

    test('refuses a request signed more than five minutes from its clock, and says that the clock is why', async () => {
      const identity = await someone()
      const now = Math.floor(Date.now() / 1000)
      // Ten seconds past the five minutes, so that a second gone by
      // between this clock and the place's changes nothing.
      for (const at of [now - 310, now + 310]) {
        const answered = await signed(identity, 'PUT', '/v1/library/a', {
          body: bytes(1),
          at,
        })
        assert.equal(answered.status, 401)
        assert.equal((await answered.json()).reason, 'clock')
      }
      assert.equal(await placeOf(place.address, identity).read('a'), undefined)
    })

    test('takes a signed write once: sent again as it was, or on another revision, it is refused and the later score stays', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      await hers.write('a', bytes(1), undefined, false)
      const at = Math.floor(Date.now() / 1000)
      const second = { body: bytes(2), sent: { 'If-Match': '"1"' }, at }
      const first = await signed(identity, 'PUT', '/v1/library/a', second)
      assert.equal(first.status, 200)
      await hers.write('a', bytes(3), 2, false)

      const again = await signed(identity, 'PUT', '/v1/library/a', second)
      assert.equal(again.status, 412)
      // The same signature under the condition that would now be taken.
      const moved = await signed(identity, 'PUT', '/v1/library/a', {
        ...second,
        sent: { 'If-Match': '"3"' },
        signedAs: { condition: '1' },
      })
      assert.equal(moved.status, 401)
      assert.deepEqual(await hers.read('a'), {
        rev: 3,
        isDeleted: false,
        body: bytes(3),
      })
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

    test('a refusal can be read by a page of any site, one for a body too large to read and one for an address that is not written right included', async () => {
      const identity = await someone()
      const large = await signed(identity, 'PUT', '/v1/library/a', {
        body: new Uint8Array(2001),
      })
      assert.equal(large.status, 413)
      assert.equal(large.headers.get('Access-Control-Allow-Origin'), '*')
      assert.equal((await large.json()).protocol, 1)
      const misspelt = await fetch(`${place.address}/v1/library/%E0%A4%A`)
      assert.equal(misspelt.status, 400)
      assert.equal(misspelt.headers.get('Access-Control-Allow-Origin'), '*')
    })

    test('holds the word that a score was deleted to its size', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.write('a', bytes(1), undefined, false)
      await assert.rejects(
        hers.write('a', new Uint8Array(129), 1, true),
        (error) => error instanceof PlaceError && error.status === 413,
      )
      await hers.write('a', new Uint8Array(128), 1, true)
    })

    test('counts what is deleted in the bytes of a key, and toward no number of scores, however much was deleted', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      for (let number = 1; number <= 20; number += 1) {
        await hers.write(`${number}`, bytes(1), undefined, false)
        await hers.write(`${number}`, new Uint8Array(30), 1, true)
      }
      for (const id of ['a', 'b', 'c', 'd']) {
        await hers.write(id, bytes(1), undefined, false)
      }
      const room = await roomAt(place.address, identity)
      assert.equal(room?.scores.count, 4)
      assert.equal(room?.scores.used, 20 * 30 + 4)
      assert.equal((await hers.changes(0)).changes.length, 24)
    })

    test('refuses one score more than one key may have, a new one and a deleted one that is put back', async () => {
      const hers = placeOf(place.address, await someone())
      const isFull = (error: unknown) =>
        error instanceof PlaceError && error.status === 507
      await hers.write('deleted', bytes(1), undefined, false)
      await hers.write('deleted', bytes(0), 1, true)
      for (const id of ['a', 'b', 'c', 'd']) {
        await hers.write(id, bytes(1), undefined, false)
      }
      await assert.rejects(hers.write('e', bytes(1), undefined, false), isFull)
      await assert.rejects(hers.write('deleted', bytes(1), 2, false), isFull)
      assert.equal((await hers.read('deleted'))?.isDeleted, true)

      // The scores it has are written all the same, and one that is deleted
      // makes room.
      await hers.write('a', bytes(2), 1, false)
      await hers.write('a', bytes(0), 2, true)
      await hers.write('deleted', bytes(1), 2, false)
    })

    test('knows no key that brings no invite code, and takes nothing from it', async () => {
      const identity = await stranger()
      const theirs = placeOf(place.address, identity)
      await assert.rejects(
        theirs.write('a', bytes(1), undefined, false),
        refusedFor('noNewKeys'),
      )
      const asked = await signed(identity, 'PUT', '/v1/library', { sent: {} })
      assert.equal(asked.status, 403)
      assert.equal((await asked.json()).reason, 'noNewKeys')
      assert.equal((await theirs.changes(0)).known, false)
    })

    test('an invite code lets one new person in, once: asking about it does not use it, they may bring it again, and it lets in nobody else', async () => {
      const code = inviteOf(await place.invite())
      await checkInvite(place.address, code)
      await checkInvite(place.address, code)
      const hers = placeOf(place.address, await stranger())
      await hers.makeKnown(code)
      await hers.makeKnown(code)
      assert.equal((await hers.changes(0)).known, true)
      await hers.write('a', bytes(1), undefined, false)

      const isUsed = refusedFor('usedInvite')
      await assert.rejects(checkInvite(place.address, code), isUsed)
      const theirs = placeOf(place.address, await stranger())
      await assert.rejects(theirs.makeKnown(code), isUsed)
      assert.equal((await theirs.changes(0)).known, false)
    })

    test('of two people who bring one invite code at the same time, one is let in', async () => {
      const code = inviteOf(await place.invite())
      const two = [await stranger(), await stranger()].map((identity) =>
        placeOf(place.address, identity),
      )
      await Promise.allSettled(two.map((one) => one.makeKnown(code)))
      const listed = await Promise.all(two.map((one) => one.changes(0)))
      assert.deepEqual(listed.map(({ known }) => known).toSorted(), [
        false,
        true,
      ])
    })

    test('once many wrong invite codes came from one sender in a minute no more of theirs is looked at, and a new person elsewhere is let in', async () => {
      await tryTooMany(place.address, { [addressHeader]: '203.0.113.7' })
      const code = inviteOf(await place.invite())
      const elsewhere = { [addressHeader]: '203.0.113.8' }
      assert.equal(await tryCode(place.address, code, elsewhere), undefined)
    })

    test('gives out what one device left for another once, and tells the device that left it when it is taken', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.leaveHandover('once', bytes(1, 2, 3))
      assert.equal(await hers.isHandoverTaken('once'), false)
      assert.deepEqual(
        await takeHandover(place.address, 'once'),
        bytes(1, 2, 3),
      )
      assert.equal(await hers.isHandoverTaken('once'), true)

      const isNone = refusedFor('noHandover')
      await assert.rejects(takeHandover(place.address, 'once'), isNone)
      await assert.rejects(takeHandover(place.address, 'never left'), isNone)
      const other = placeOf(place.address, await someone())
      await assert.rejects(other.isHandoverTaken('once'), isNone)
    })

    test('gives out nothing that the device that left it took back, and forgets by that of none that was taken', async () => {
      const hers = placeOf(place.address, await someone())
      const other = placeOf(place.address, await someone())
      await hers.leaveHandover('taken back', bytes(1))
      await other.takeBackHandover('taken back')
      assert.equal(await hers.isHandoverTaken('taken back'), false)
      await hers.takeBackHandover('taken back')
      await assert.rejects(
        takeHandover(place.address, 'taken back'),
        refusedFor('noHandover'),
      )
      await hers.leaveHandover('taken', bytes(1))
      await takeHandover(place.address, 'taken')
      await hers.takeBackHandover('taken')
      assert.equal(await hers.isHandoverTaken('taken'), true)
    })

    test('of two devices that ask at once for what was left, one is given it', async () => {
      const hers = placeOf(place.address, await someone())
      await hers.leaveHandover('raced for', bytes(1))
      const asked = await Promise.allSettled(
        [1, 2].map(() => takeHandover(place.address, 'raced for')),
      )
      assert.deepEqual(asked.map(({ status }) => status).toSorted(), [
        'fulfilled',
        'rejected',
      ])
    })

    test('keeps the last thing one key left for a device, of the size of a sealed secret at most, and nothing from a key it does not know', async () => {
      const hers = placeOf(place.address, await someone())
      const isNone = refusedFor('noHandover')
      await hers.leaveHandover('first', bytes(1))
      await hers.leaveHandover('second', bytes(2))
      await assert.rejects(takeHandover(place.address, 'first'), isNone)
      await assert.rejects(hers.isHandoverTaken('first'), isNone)
      await assert.rejects(
        hers.leaveHandover('third', new Uint8Array(129)),
        (error) => error instanceof PlaceError && error.status === 413,
      )
      assert.deepEqual(await takeHandover(place.address, 'second'), bytes(2))

      const theirs = placeOf(place.address, await stranger())
      await assert.rejects(
        theirs.leaveHandover('fourth', bytes(1)),
        refusedFor('noNewKeys'),
      )
      await assert.rejects(takeHandover(place.address, 'fourth'), isNone)
    })

    // Last, since for the rest of the minute the place then takes no code
    // from a sender whose address it isn't told.
    test('whoever is in goes on where too many wrong invite codes were tried', async () => {
      const hers = placeOf(place.address, await someone())
      await tryTooMany(place.address, {})
      await hers.write('a', bytes(1), undefined, false)
    })
  })
}

test('codes tried all at once are held to twenty a minute, a right one too, and the next minute it lets its person in', async (t) => {
  const place = await startOnNode()
  t.after(() => place.stop())
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const code = inviteOf(await place.invite())
  const tries = await Promise.allSettled(
    Array.from({ length: 50 }, () => checkInvite(place.address, WRONG)),
  )
  const reasons = tries.map((one) =>
    one.status === 'rejected' ? one.reason.reason : 'none',
  )
  const count = (reason: Reason) =>
    reasons.filter((one) => one === reason).length
  assert.equal(count('wrongInvite'), 20)
  assert.equal(count('tooManyTries'), 30)
  const hers = placeOf(place.address, await stranger())
  await assert.rejects(hers.makeKnown(code), refusedFor('tooManyTries'))

  t.mock.timers.tick(60_000)
  await hers.makeKnown(code)
  assert.equal((await hers.changes(0)).known, true)
})

test('behind a proxy a sender is the address the proxy adds last, and of an IPv6 one its first half', async (t) => {
  const place = await startOnNode({ PLACE_BEHIND_PROXY: 'yes' })
  t.after(() => place.stop())
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const triedFrom = (forwarded: string) =>
    tryCode(place.address, WRONG, { 'X-Forwarded-For': forwarded })
  for (const [sender, same, other] of [
    ['203.0.113.7', '198.51.100.1, 203.0.113.7', '203.0.113.7, 198.51.100.1'],
    ['203.0.113.9', '::ffff:203.0.113.9', '::ffff:203.0.113.10'],
    ['2001:db8:1:2::1', '2001:DB8:1:2:a:b:c:d', '2001:db8:1:3::1'],
    ['2001:db8::1', '2001:db8:0:0:ffff::2', '2001:db8:0:1::1'],
  ] as const) {
    for (let tried = 0; tried < 20; tried += 1) {
      assert.equal(await triedFrom(sender), 'wrongInvite')
    }
    assert.equal(await triedFrom(same), 'tooManyTries')
    assert.equal(await triedFrom(other), 'wrongInvite')
  }
})

test('with no proxy named, an address that a sender writes in a header is not believed', async (t) => {
  const place = await startOnNode()
  t.after(() => place.stop())
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const triedAs = (last: number) =>
    tryCode(place.address, WRONG, { 'X-Forwarded-For': `203.0.113.${last}` })
  for (let last = 1; last <= 20; last += 1) {
    assert.equal(await triedAs(last), 'wrongInvite')
  }
  assert.equal(await triedAs(21), 'tooManyTries')
})

test('who tried a code is held as a hash, and forgotten when another tries one in a later minute', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({ PLACE_BEHIND_PROXY: 'yes' }, file)
  t.after(() => place.stop())
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const database = new DatabaseSync(file)
  t.after(() => database.close())
  const senders = () =>
    database
      .prepare('SELECT sender FROM tries')
      .all()
      .map(({ sender }) => String(sender))
  const triedFrom = (address: string) =>
    tryCode(place.address, WRONG, { 'X-Forwarded-For': address })

  await triedFrom('203.0.113.7')
  const [first = '', ...more] = senders()
  assert.match(first, /^[0-9a-f]{64}$/)
  assert.deepEqual(more, [])
  t.mock.timers.tick(60_000)
  await triedFrom('203.0.113.8')
  assert.equal(senders().length, 1)
  assert.equal(senders().includes(first), false)
})

test('what is left for another device can be taken for five minutes, and is not kept after that, nor once it is taken', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const database = new DatabaseSync(file)
  t.after(() => database.close())
  const held = () =>
    database.prepare('SELECT name, sealed FROM handovers').all()
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const hers = placeOf(place.address, await someoneAt(place))

  await hers.leaveHandover('in time', bytes(1))
  t.mock.timers.tick(299_000)
  assert.deepEqual(await takeHandover(place.address, 'in time'), bytes(1))
  assert.deepEqual(
    held().map((row) => ({ ...row })),
    [{ name: 'in time', sealed: null }],
  )
  // Whoever left it asks a moment later, and is told so for a minute more.
  t.mock.timers.tick(30_000)
  assert.equal(await hers.isHandoverTaken('in time'), true)

  await hers.leaveHandover('too late', bytes(1))
  t.mock.timers.tick(300_000)
  await assert.rejects(
    takeHandover(place.address, 'too late'),
    refusedFor('noHandover'),
  )
  assert.deepEqual(held(), [])
})

test('the command that makes invite codes shows each once, and the place holds none of them, but only what tells a right one', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const codes = await madeInvites(['10'], { PLACE_DB: file })
  assert.equal(new Set(codes).size, 10)
  for (const code of codes) await checkInvite(place.address, inviteOf(code))

  const held = await readFile(file, 'latin1')
  for (const code of codes) {
    assert.equal(held.includes(code), false)
    assert.equal(held.includes(inviteOf(code)), false)
  }
  await assert.rejects(madeInvites(['0'], { PLACE_DB: file }))
})

for (const runtime of ['Node with SQLite', 'a Worker with D1']) {
  test(`a place on ${runtime} from before there were invite codes is brought along: who is in stays in with their scores, and a new person needs a code`, async (t) => {
    const identity = await stranger()
    const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
    t.after(() => rm(folder, { recursive: true }))
    const file = join(folder, 'place.sqlite')
    const isOnNode = runtime.startsWith('Node')
    const place = isOnNode
      ? await startOldOnNode(identity.key, file)
      : await startOldOnWorker(identity.key)
    t.after(() => place.stop())
    const hers = placeOf(place.address, identity)
    assert.deepEqual((await hers.read('a'))?.body, bytes(7))
    // What was there before the place counted it is counted.
    assert.equal((await roomAt(place.address, identity))?.used, 1)
    await hers.write('a', bytes(8), 1, false)
    await assert.rejects(
      placeOf(place.address, await stranger()).makeKnown(''),
      refusedFor('noNewKeys'),
    )
    await someoneAt(place)
  })
}

test('what a place held of passkeys is gone once it is brought up to date', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const { key } = await stranger()
  await (await startOldOnNode(key, file)).stop()
  const database = new DatabaseSync(file)
  t.after(() => database.close())
  const tables = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
  assert.deepEqual(tables.map(({ name }) => name).toSorted(), [
    'changes_asked',
    'features',
    'file_parts',
    'file_puts',
    'files',
    'handovers',
    'invites',
    'library',
    'library_version_files',
    'library_versions',
    'migrations',
    'owners',
    'store',
    'tries',
  ])
})

test('a place that kept deletions as versions, and counted no scores, has none of the first and the right number of the second once it is brought up to date', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const identity = await stranger()
  const database = new DatabaseSync(file)
  // A score that was changed, deleted, and put back, one that is deleted, and
  // one that is as it was made. The word of a deletion is 30 bytes.
  database.exec(`${await madeUpTo(7)}
    PRAGMA user_version = 7;
    ${letIn(identity.key)};
    INSERT INTO library (owner, id, rev, seq, body, written, deleted) VALUES
      ('${identity.key}', 'back', 4, 4, zeroblob(200), 0, 0),
      ('${identity.key}', 'gone', 2, 6, zeroblob(30), 0, 1),
      ('${identity.key}', 'new', 1, 7, zeroblob(150), 0, 0);
    INSERT INTO library_versions (owner, id, rev, body, written) VALUES
      ('${identity.key}', 'back', 1, zeroblob(100), 0),
      ('${identity.key}', 'back', 2, zeroblob(110), 0),
      ('${identity.key}', 'back', 3, zeroblob(30), 0);`)
  database.close()

  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const hers = placeOf(place.address, identity)
  assert.equal(await hers.read('back', 3), undefined)
  assert.equal((await hers.read('back', 2))?.body.length, 110)
  assert.equal((await hers.read('gone'))?.isDeleted, true)
  const room = await roomAt(place.address, identity)
  assert.equal(room?.scores.count, 2)
  assert.equal(room?.scores.used, 200 + 30 + 150 + 100 + 110)
})

// A database in memory with a place's tables and one person in it.
async function inMemory(t: TestContext) {
  const database = new DatabaseSync(':memory:')
  t.after(() => database.close())
  const identity = await stranger()
  database.exec(`${await madeUpTo(8)} ${letIn(identity.key)};`)
  return { database, hers: placeOf('https://place.example', identity) }
}

// Has `answer` answer what is asked of any address for the time of a test.
function answering(
  t: TestContext,
  answer: (request: Request) => Promise<Response>,
): void {
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) =>
    answer(new Request(url, init)),
  )
}

test('an edit writes as many rows once a score has all its earlier versions as before', async (t) => {
  const { database, hers } = await inMemory(t)
  const place = createPlace(
    {
      all: async (sql, ...values) => database.prepare(sql).all(...values),
      run: async (sql, ...values) =>
        Number(database.prepare(sql).run(...values).changes),
    },
    readSettings({}),
  )
  answering(t, (request) => place(request))
  const written = () =>
    Number(database.prepare('SELECT total_changes() AS rows').get()?.rows)
  await hers.write('a', bytes(1), undefined, false)
  for (let rev = 1; rev <= 12; rev += 1) {
    const before = written()
    await hers.write('a', bytes(1), rev, false)
    // The score, what it held before, and the bytes of its owner for each.
    assert.equal(written() - before, 4)
  }
})

test('once D1 has done all it may in a day, a page is told that this is why, and what D1 still answers is given out', async (t) => {
  const { database, hers } = await inMemory(t)
  // As D1's documentation has it.
  const whyNot = (kind: 'read' | 'write') =>
    new Error(
      `D1_ERROR: Your account has exceeded D1's free tier daily row ${kind} limit.`,
    )
  let isRead = false
  let isWritten = false
  const DB = {
    prepare: (sql: string) => ({
      bind: (...values: Value[]) => ({
        async all() {
          if (isRead) throw whyNot('read')
          return { results: database.prepare(sql).all(...values) }
        },
        async run() {
          if (isWritten) throw whyNot('write')
          const { changes } = database.prepare(sql).run(...values)
          return { meta: { changes: Number(changes) } }
        },
      }),
    }),
  }
  answering(t, (request) => worker.fetch(request, { DB }))
  const said = t.mock.method(console, 'error', () => {})
  await hers.write('a', bytes(1), undefined, false)

  isWritten = true
  database.exec('UPDATE owners SET seen = 0')
  await assert.rejects(hers.write('a', bytes(2), 1, false), (error) => {
    assert.ok(error instanceof PlaceError)
    assert.deepEqual([error.status, error.reason], [503, 'dayOver'])
    return true
  })
  assert.deepEqual((await hers.read('a'))?.body, bytes(1))
  assert.equal(said.mock.callCount(), 2)

  isRead = true
  await assert.rejects(hers.read('a'), refusedFor('dayOver'))

  isRead = false
  isWritten = false
  await hers.write('a', bytes(2), 1, false)
})

test('a backup put back on Node is a store with the same scores and a new id, and is written over no file that is there', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-place-'))
  t.after(() => rm(folder, { recursive: true }))
  const backup = join(folder, 'backup.sqlite')
  const file = join(folder, 'place.sqlite')
  const restore = () =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../src/restore.ts', import.meta.url)), backup],
      { env: { ...process.env, PLACE_DB: file }, stdio: 'pipe' },
    )

  const before = await startOnNode({}, backup)
  const identity = await someoneAt(before)
  await placeOf(before.address, identity).write('a', bytes(1), undefined, false)
  const store = await storeOf(before.address)
  await before.stop()

  restore()
  const restored = await startOnNode({}, file)
  t.after(() => restored.stop())
  const renewed = await storeOf(restored.address)
  assert.match(renewed, /^[0-9a-f]{32}$/)
  assert.notEqual(renewed, store)
  const held = await placeOf(restored.address, identity).read('a')
  assert.deepEqual(held?.body, bytes(1))

  assert.throws(restore, /EEXIST/)
})
