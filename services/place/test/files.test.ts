// What a place does with people's files, proved the same on both runtimes:
// the Node program with a folder, and the Worker with a bucket in
// Cloudflare's local runtime.

import assert from 'node:assert/strict'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, describe, test, type TestContext } from 'node:test'
import {
  adminOf,
  filesOf,
  identityOf,
  newSecret,
  PlaceError,
  placeOf,
  roomAt,
  type Identity,
} from '@gakufu/place'
import { sha256Hex, type Reason } from '@gakufu/place/protocol'
import { MovedOn } from '../../../packages/place/src/client.ts'
import {
  askSigned,
  newFolder,
  someoneAt,
  startOnNode,
  startOnWorker,
  type TestPlace,
} from './testPlace.ts'

const DAY = 86_400_000
// How many bytes sealing a part adds.
const SEAL = 28

const bytes = (...values: number[]) => Uint8Array.from(values)
// A file of `size` bytes that are all `value`.
const fileOf = (size: number, value = 1) =>
  new Blob([new Uint8Array(size).fill(value)])
const bytesIn = async (file: Blob | undefined) =>
  file && new Uint8Array(await file.arrayBuffer())

const refusedFor = (reason: Reason) => (error: unknown) =>
  error instanceof PlaceError && error.reason === reason

// The id of a file no device made, for a request written by hand.
const ID = 'aaaaaaaaaaaaaaaaaaaaaa'

// Sends one part of a file as a request written by hand, signed as whoever
// `identity` is, and saying what `said` changes of what is so.
async function sendPart(
  place: TestPlace,
  identity: Identity,
  body: Uint8Array<ArrayBuffer>,
  said: {
    part?: number | string
    of?: number
    sha256?: string
    id?: string
  } = {},
): Promise<Response> {
  const sha256 = said.sha256 ?? (await sha256Hex(body))
  const { part = 1, of = 1, id = ID } = said
  return askSigned(
    place,
    identity,
    'PUT',
    `/v1/files/${id}?part=${part}&of=${of}&sha256=${sha256}`,
    { body, sent: {}, signedAs: { body: { sha256 } } },
  )
}

for (const [runtime, start] of [
  ['Node with a folder', startOnNode],
  ['a Worker with a bucket', startOnWorker],
] as const) {
  describe(`files at a place on ${runtime}`, () => {
    let place: TestPlace
    before(async () => {
      // Small enough for a test to reach.
      place = await start({ PLACE_PERSON_BYTES: '5000', PLACE_MOST_FILES: '4' })
    })
    after(() => place.stop())
    const someone = () => someoneAt(place)
    const filesFor = (identity: Identity) => filesOf(place.address, identity)
    const usedBy = async (identity: Identity) =>
      (await roomAt(place.address, identity))?.used

    test('keeps a file of more than one part, gives it out whole and in part, and keeps one that is put twice once', async () => {
      const identity = await someone()
      await adminOf(place.address, place.admin).setLimit(
        identity.key,
        10_000_000,
      )
      const PART = 4 * 1024 * 1024
      const content = new Uint8Array(PART + 10).fill(7)
      content.set([1, 2, 3, 4], PART - 2)
      const file = new Blob([content])
      const files = filesFor(identity)
      const sent: number[] = []
      const name = await files.put(file, (count) => sent.push(count))
      assert.deepEqual(sent, [PART, PART + 10])
      assert.equal(name.bytes, PART + 10)
      assert.match(name.id, /^[\w-]{22}$/)

      const whole = await bytesIn(await files.read(name))
      assert.equal(Buffer.compare(whole ?? bytes(), content), 0)
      // Over the end of one part and the start of the next.
      const over = await bytesIn(await files.read(name, PART - 3, PART + 3))
      assert.deepEqual(over, bytes(7, 1, 2, 3, 4, 7))
      const end = await bytesIn(await files.read(name, PART + 8))
      assert.deepEqual(end, bytes(7, 7))

      assert.deepEqual(await files.put(file), name)
      assert.equal(await usedBy(identity), PART + 10 + 2 * SEAL)
    })

    test('two devices that put one file at once keep one file', async () => {
      const identity = await someone()
      const names = await Promise.all(
        [1, 2].map(() => filesFor(identity).put(fileOf(1000))),
      )
      assert.deepEqual(names[0], names[1])
      assert.equal(await usedBy(identity), 1000 + SEAL)
      const read = names[0] && (await filesFor(identity).read(names[0]))
      assert.equal(read?.size, 1000)
    })

    test('the same file of two people is two files, and neither can read, describe, or take away the other’s', async () => {
      const hers = await someone()
      const his = await someone()
      const name = await filesFor(hers).put(fileOf(100))
      assert.notEqual((await filesFor(his).put(fileOf(100))).id, name.id)

      const stranger = await identityOf(newSecret())
      for (const other of [his, stranger]) {
        assert.equal(await filesFor(other).read(name), undefined)
        const asked = await askSigned(
          place,
          other,
          'GET',
          `/v1/files/${name.id}`,
          { sent: {} },
        )
        assert.equal(asked.status, 404)
        await filesFor(other).remove(name.id)
      }
      assert.equal((await filesFor(hers).read(name))?.size, 100)
      for (const method of ['GET', 'DELETE']) {
        const unsigned = await fetch(
          `${place.address}/v1/files/${name.id}?part=1`,
          { method },
        )
        assert.equal(unsigned.status, 401)
      }
    })

    test('takes no part from a key it does not know, nor one that is not signed', async () => {
      const stranger = await identityOf(newSecret())
      const refused = await sendPart(place, stranger, bytes(1))
      assert.equal(refused.status, 403)
      assert.equal((await refused.json()).reason, 'noNewKeys')
      const unsigned = await fetch(
        `${place.address}/v1/files/${ID}?part=1&of=1&sha256=${'0'.repeat(64)}`,
        { method: 'PUT', body: bytes(1) },
      )
      assert.equal(unsigned.status, 401)
    })

    test('keeps no part that is not what was signed, that is too large, or that is numbered wrongly', async () => {
      const identity = await someone()
      const another = await sha256Hex(bytes(2))
      const altered = await sendPart(place, identity, bytes(1), {
        sha256: another,
      })
      assert.equal(altered.status, 500)
      const large = new Uint8Array(4 * 1024 * 1024 + SEAL + 1)
      assert.equal((await sendPart(place, identity, large)).status, 413)
      for (const said of [
        { part: 0 },
        { part: 2 },
        { part: '1.5' },
        { of: 251 },
        { sha256: 'x' },
        { id: 'short' },
        { id: 'a%2F..%2Faaaaaaaaaaaaaaa' },
      ]) {
        const refused = await sendPart(place, identity, bytes(1), said)
        assert.equal(refused.status, 400, JSON.stringify(said))
      }
      const held = await filesFor(identity).read({ id: ID, bytes: 1 })
      assert.equal(held, undefined)
      // The part as it was signed is taken after all that.
      assert.equal((await sendPart(place, identity, bytes(1))).status, 200)
    })

    test('refuses a file past the room a person has, keeps their scores all the same, and has the room again once a file is taken away', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      const files = filesFor(identity)
      await hers.write('a', new Uint8Array(1000), undefined, false)
      const name = await files.put(fileOf(3000))
      assert.deepEqual(await roomAt(place.address, identity), {
        used: 4000 + SEAL,
        limit: 5000,
        scores: { used: 1000, limit: 20_971_520, count: 1, most: 2000 },
        hasFiles: true,
        isAdmin: false,
      })
      await assert.rejects(files.put(fileOf(3000, 2)), refusedFor('roomFull'))
      await hers.write('b', new Uint8Array(2000), undefined, false)

      assert.equal(await files.remove(name.id), true)
      assert.equal(await files.read(name), undefined)
      assert.equal(await usedBy(identity), 3000)
      await files.put(fileOf(1900, 2))
    })

    test('refuses one file more than a person may have', async () => {
      const files = filesFor(await someone())
      for (const value of [1, 2, 3, 4]) await files.put(fileOf(1, value))
      await assert.rejects(files.put(fileOf(1, 5)), refusedFor('roomFull'))
    })

    test('takes a score that names files only once each is there whole, and at the revision the score is at', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      const files = filesFor(identity)
      const isMissing = refusedFor('noFile')
      await assert.rejects(
        hers.write('a', bytes(1), undefined, false, [ID]),
        isMissing,
      )
      assert.equal(await hers.read('a'), undefined)
      // The first of two parts.
      await sendPart(place, identity, bytes(1), { part: 1, of: 2 })
      await assert.rejects(
        hers.write('a', bytes(1), undefined, false, [ID]),
        isMissing,
      )
      await sendPart(place, identity, bytes(2), { part: 2, of: 2 })
      const { id } = await files.put(fileOf(10))
      await hers.write('a', bytes(1), undefined, false, [ID, id])
      await assert.rejects(
        hers.write('a', bytes(2), 1, false, [ID, 'bbbbbbbbbbbbbbbbbbbbbb']),
        isMissing,
      )
      await assert.rejects(hers.write('a', bytes(2), 7, false, [ID]), MovedOn)
      assert.deepEqual((await hers.read('a'))?.body, bytes(1))

      const other = placeOf(place.address, await someone())
      await assert.rejects(
        other.write('a', bytes(1), undefined, false, [id]),
        isMissing,
      )
    })

    test('keeps a file for as long as a score, or what it held before its last ten writes, names it', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      const files = filesFor(identity)
      const name = await files.put(fileOf(10))
      await hers.write('a', bytes(1), undefined, false, [name.id])
      assert.equal(await files.remove(name.id), false)
      // An app from before there were files says nothing of them.
      await hers.write('a', bytes(2), 1, false)
      assert.equal(await files.remove(name.id), false)

      await hers.write('a', bytes(3), 2, false, [])
      for (let rev = 3; rev < 12; rev += 1) {
        await hers.write('a', bytes(rev), rev, false, [])
      }
      assert.deepEqual((await hers.read('a', 2))?.body, bytes(2))
      assert.equal(await files.remove(name.id), false)
      assert.equal((await files.read(name))?.size, 10)

      await hers.write('a', bytes(1), 12, false, [])
      assert.equal(await hers.read('a', 2), undefined)
      assert.equal(await files.remove(name.id), true)
    })

    test('a file that two scores name stays until both are deleted', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      const files = filesFor(identity)
      const { id } = await files.put(fileOf(10))
      await hers.write('a', bytes(1), undefined, false, [id])
      await hers.write('b', bytes(1), undefined, false, [id])
      await hers.write('a', bytes(0), 1, true)
      assert.equal(await files.remove(id), false)
      await hers.write('b', bytes(0), 1, true)
      assert.equal(await files.remove(id), true)
    })
  })
}

// A place on Node with its database and its folder where a test can look,
// and the clock held.
async function heldPlace(t: TestContext, env: Record<string, string> = {}) {
  const folder = await newFolder()
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const kept = join(folder, 'files')
  const place = await startOnNode(env, file, kept)
  t.after(() => place.stop())
  const database = new DatabaseSync(file)
  t.after(() => database.close())
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const identity = await someoneAt(place)
  return {
    place,
    database,
    identity,
    hers: placeOf(place.address, identity),
    files: filesOf(place.address, identity),
    stored: () => readdir(kept),
    kept,
  }
}

test('a file whose upload broke off is gone after a week without another part, and its room with it', async (t) => {
  const { place, identity, hers, stored } = await heldPlace(t)
  await sendPart(place, identity, bytes(1), { part: 1, of: 3 })
  t.mock.timers.tick(6 * DAY)
  await sendPart(place, identity, bytes(2), { part: 2, of: 3 })
  t.mock.timers.tick(6 * DAY)
  await hers.write('a', bytes(1), undefined, false)
  assert.equal((await stored()).length, 2)

  t.mock.timers.tick(2 * DAY)
  await hers.write('b', bytes(1), undefined, false)
  assert.deepEqual(await stored(), [])
  assert.equal((await roomAt(place.address, identity))?.used, 2)
})

test('a file goes a month after the last score that named it was deleted, not sooner, and one that is named stays for good', async (t) => {
  const { hers, files, stored } = await heldPlace(t)
  const dropped = await files.put(fileOf(10, 1))
  const kept = await files.put(fileOf(10, 2))
  await hers.write('a', bytes(1), undefined, false, [dropped.id])
  await hers.write('b', bytes(1), undefined, false, [kept.id])
  t.mock.timers.tick(100 * DAY)
  // It is due by now and looked at, and named.
  await hers.write('c', bytes(1), undefined, false)
  assert.equal((await stored()).length, 2)

  await hers.write('a', bytes(0), 1, true)
  t.mock.timers.tick(30 * DAY)
  await hers.write('c', bytes(2), 1, false)
  assert.equal((await files.read(dropped))?.size, 10)
  // A device that was away may still put its score back.
  await hers.write('a', bytes(1), 2, false, [dropped.id])
  t.mock.timers.tick(40 * DAY)
  await hers.write('c', bytes(3), 2, false)
  assert.equal((await files.read(dropped))?.size, 10)

  await hers.write('a', bytes(0), 3, true)
  t.mock.timers.tick(32 * DAY)
  await hers.write('c', bytes(4), 3, false)
  assert.equal(await files.read(dropped), undefined)
  assert.equal((await files.read(kept))?.size, 10)
  assert.equal((await stored()).length, 1)
})

test('a score that is put back after its file went is refused, and taken once the file is put again', async (t) => {
  const { hers, files } = await heldPlace(t)
  const { id } = await files.put(fileOf(10))
  await hers.write('a', bytes(1), undefined, false, [id])
  await hers.write('a', bytes(0), 1, true)
  assert.equal(await files.remove(id), true)
  await assert.rejects(
    hers.write('a', bytes(1), 2, false, [id]),
    refusedFor('noFile'),
  )
  await files.put(fileOf(10))
  await hers.write('a', bytes(1), 2, false, [id])
})

test('a file whose bytes are gone from the folder is said to be lacking to a device that asks for it, and is whole again once it is put again', async (t) => {
  const { hers, files, stored, kept } = await heldPlace(t)
  const name = await files.put(fileOf(10))
  await hers.write('a', bytes(1), undefined, false, [name.id])
  assert.equal(await files.isWhole(name), true)
  assert.deepEqual(await files.lacking(), [])
  for (const part of await stored()) await rm(join(kept, part))

  assert.equal(await files.isWhole(name), false)
  assert.deepEqual(await files.lacking(), [name.id])
  assert.equal(await files.read(name), undefined)
  // The score stays as it is, and is not written anew until the file is there.
  await assert.rejects(
    hers.write('a', bytes(2), 1, false, [name.id]),
    refusedFor('noFile'),
  )
  assert.deepEqual((await hers.read('a'))?.body, bytes(1))

  await files.put(fileOf(10))
  assert.equal((await files.read(name))?.size, 10)
  assert.deepEqual(await files.lacking(), [])
  await hers.write('a', bytes(2), 1, false, [name.id])
})

test('the names of a score’s files count against the room for scores, with those it held before', async (t) => {
  const { place, identity, hers, files } = await heldPlace(t)
  const used = async () => (await roomAt(place.address, identity))?.scores.used
  const { id } = await files.put(fileOf(10))
  // A name has 22 letters, and stands in quotes and brackets.
  await hers.write('a', bytes(1), undefined, false, [id])
  assert.equal(await used(), 1 + 26)
  await hers.write('a', bytes(1), 1, false, [id])
  assert.equal(await used(), 2 * (1 + 26))
  await hers.write('a', bytes(1), 2, true)
  assert.equal(await used(), 1)
})

test('a file is whole once each of its parts is, though the place stopped before it was done with the last', async (t) => {
  const { place, identity, database, hers } = await heldPlace(t)
  await sendPart(place, identity, bytes(1), { part: 1, of: 2 })
  await sendPart(place, identity, bytes(2), { part: 2, of: 2 })
  // As it stands where the bytes of the last came and nothing after that.
  database.exec('UPDATE file_parts SET is_held = 0 WHERE part = 2')
  await assert.rejects(
    hers.write('a', bytes(1), undefined, false, [ID]),
    refusedFor('noFile'),
  )
  database.exec('UPDATE file_parts SET is_held = 1 WHERE part = 2')
  await hers.write('a', bytes(1), undefined, false, [ID])
})

test('a part that comes while its file is taken away is counted until it goes, and leaves nothing behind', async (t) => {
  const { place, identity, database, hers, files, stored } = await heldPlace(t)
  // As a part stands while its bytes are on their way.
  await sendPart(place, identity, bytes(1), { part: 1, of: 2 })
  database.exec(`INSERT INTO file_parts (stem, part, owner, bytes, begun)
    SELECT stem, 2, owner, 500, unixepoch() FROM files`)
  assert.equal(await files.remove(ID), true)
  assert.equal((await roomAt(place.address, identity))?.used, 500)
  // Begun anew, it is another file, which the old one's end does not touch.
  await sendPart(place, identity, bytes(1))

  t.mock.timers.tick(2 * DAY)
  await hers.write('a', bytes(1), undefined, false)
  assert.equal((await roomAt(place.address, identity))?.used, 2)
  assert.equal((await stored()).length, 1)
  assert.equal((await sendPart(place, identity, bytes(1))).status, 200)
})

test('files sent at once are held to a person’s room and to the whole server’s, and each says which is full', async (t) => {
  const { place, files } = await heldPlace(t, {
    PLACE_PERSON_BYTES: '5000',
    PLACE_ALL_BYTES: '7000',
  })
  const other = filesOf(place.address, await someoneAt(place))
  async function reasons(hers: typeof files) {
    const tried = await Promise.allSettled(
      [1, 2, 3, 4, 5, 6].map((value) => hers.put(fileOf(1000, value))),
    )
    return tried.map((one) =>
      one.status === 'rejected' ? one.reason.reason : 'taken',
    )
  }
  assert.deepEqual((await reasons(files)).toSorted(), [
    'roomFull',
    'roomFull',
    'taken',
    'taken',
    'taken',
    'taken',
  ])
  assert.deepEqual((await reasons(other)).toSorted(), [
    'serverFull',
    'serverFull',
    'serverFull',
    'serverFull',
    'taken',
    'taken',
  ])
})

test('takes so many parts a day from one person, and so many from everyone, and more the next day', async (t) => {
  const { place, files } = await heldPlace(t, {
    PLACE_PERSON_PARTS_A_DAY: '2',
    PLACE_PARTS_A_DAY: '3',
  })
  const other = filesOf(place.address, await someoneAt(place))
  const isMany = refusedFor('manyFiles')
  await files.put(fileOf(10, 1))
  await files.put(fileOf(10, 2))
  await assert.rejects(files.put(fileOf(10, 3)), isMany)
  // One that is there is not sent again, and not counted.
  await files.put(fileOf(10, 1))
  await other.put(fileOf(10, 1))
  await assert.rejects(other.put(fileOf(10, 2)), isMany)
  t.mock.timers.tick(DAY)
  await files.put(fileOf(10, 3))
  await other.put(fileOf(10, 2))
})

test('a place with no folder keeps scores as ever, and says that it has no room for files', async (t) => {
  const folder = await newFolder()
  t.after(() => rm(folder, { recursive: true }))
  const place = await startOnNode({}, join(folder, 'place.sqlite'))
  t.after(() => place.stop())
  const identity = await someoneAt(place)
  const hers = placeOf(place.address, identity)
  await hers.write('a', bytes(1), undefined, false)
  await assert.rejects(
    filesOf(place.address, identity).put(fileOf(1)),
    refusedFor('noFiles'),
  )
  assert.equal((await sendPart(place, identity, bytes(1))).status, 507)
  assert.deepEqual(await roomAt(place.address, identity), {
    used: 1,
    limit: 20_971_520,
    scores: { used: 1, limit: 20_971_520, count: 1, most: 2000 },
    hasFiles: false,
    isAdmin: false,
  })
})
