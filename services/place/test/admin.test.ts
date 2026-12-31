// What an admin of a place sees and does, and that nobody else can, proved
// the same on both runtimes.

import assert from 'node:assert/strict'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import {
  adminOf,
  checkInvite,
  filesOf,
  identityOf,
  inviteOf,
  newSecret,
  PlaceError,
  placeOf,
  roomAt,
  type Identity,
} from '@gakufu/place'
import { inviteHash, type Reason } from '@gakufu/place/protocol'
import {
  askSigned,
  markAdmin,
  newFolder,
  someoneAt,
  startOnNode,
  startOnWorker,
  type TestPlace,
} from './testPlace.ts'

const bytes = (...values: number[]) => Uint8Array.from(values)
const json = (value: unknown) =>
  new Uint8Array(new TextEncoder().encode(JSON.stringify(value)))
const refusedFor = (reason: Reason) => (error: unknown) =>
  error instanceof PlaceError && error.reason === reason
const refusedWith = (status: number) => (error: unknown) =>
  error instanceof PlaceError && error.status === status

for (const [runtime, start] of [
  ['Node with SQLite', startOnNode],
  ['a Worker with D1', startOnWorker],
] as const) {
  describe(`an admin of a place on ${runtime}`, () => {
    let place: TestPlace
    before(async () => {
      place = await start()
    })
    after(() => place.stop())
    const someone = () => someoneAt(place)
    const admin = () => adminOf(place.address, place.admin)
    // How a person stands in the admin's list.
    async function listed({ key }: Identity) {
      const { people } = await admin().people()
      return people.find((one) => one.key === key)
    }

    test('sees who is in, by the name on the code that let them in, with what each uses and nothing of what it is', async () => {
      const began = Math.floor(Date.now() / 1000)
      const code = inviteOf((await admin().makeInvite('Sam Ó 5')).code)
      const sam = await identityOf(newSecret())
      const his = placeOf(place.address, sam)
      await his.makeKnown(code)
      await his.write('a', new Uint8Array(100), undefined, false)
      await his.write('a', new Uint8Array(50), 1, false)
      await his.write('b', bytes(1), undefined, false)
      await his.write('b', bytes(2, 2), 1, true)
      await filesOf(place.address, sam).put(new Blob([new Uint8Array(1000)]))

      const { joined, seen, ...said } = (await listed(sam)) ?? {}
      assert.deepEqual(said, {
        key: sam.key,
        scores: 1,
        // Both of what the first score held, the word that the second was
        // deleted, and the file as it is sealed.
        used: 100 + 50 + 2 + 1000 + 28,
        limit: 900_000_000,
        scoreRoom: { used: 152, limit: 20_971_520, count: 1, most: 2000 },
        isBlocked: false,
        isAdmin: false,
        invite: await inviteHash(code),
        name: 'Sam Ó 5',
      })
      assert.ok(joined !== undefined && joined >= began)
      assert.ok(seen !== undefined && seen >= began)
      const { used, limit, people } = await admin().people()
      assert.equal(limit, 9_500_000_000)
      assert.equal(
        used,
        people.reduce((sum, one) => sum + one.used, 0),
      )
      // Being an admin opens nobody's scores.
      const theirs = placeOf(place.address, place.admin)
      assert.equal(await theirs.read('a'), undefined)
    })

    test('makes codes that each let one person in, lists those nobody has used, and takes them back', async () => {
      const kept = inviteOf((await admin().makeInvite('Ana')).code)
      const cancelled = inviteOf((await admin().makeInvite('')).code)
      const waiting = async () => (await admin().people()).invites
      const hashes = await Promise.all([kept, cancelled].map(inviteHash))
      const both = (await waiting()).filter(({ hash }) => hashes.includes(hash))
      assert.deepEqual(both.map(({ name }) => name).toSorted(), [
        'Ana',
        undefined,
      ])

      await admin().cancelInvite(await inviteHash(cancelled))
      await assert.rejects(
        checkInvite(place.address, cancelled),
        refusedFor('wrongInvite'),
      )
      const ana = await identityOf(newSecret())
      await placeOf(place.address, ana).makeKnown(kept)
      const left = await waiting()
      assert.equal(
        left.some(({ hash }) => hashes.includes(hash)),
        false,
      )
      // A code that was used can't be taken back, and says who came with it.
      await assert.rejects(
        admin().cancelInvite(await inviteHash(kept)),
        refusedFor('usedInvite'),
      )
      assert.equal((await listed(ana))?.name, 'Ana')
    })

    test('blocks a person, who is then refused everything, and lets them on again with all they had', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      const files = filesOf(place.address, identity)
      const name = await files.put(new Blob(['a page']))
      await hers.write('a', bytes(1), undefined, false, [name.id])
      await admin().setBlocked(identity.key, true)
      assert.equal((await listed(identity))?.isBlocked, true)
      for (const ask of [
        () => hers.changes(0),
        () => hers.write('a', bytes(2), 1, false),
        () => files.read(name),
        () => files.put(new Blob(['another'])),
        () => roomAt(place.address, identity),
      ]) {
        const isBlocked = refusedFor('blocked')
        await assert.rejects(ask(), isBlocked)
      }
      await admin().setBlocked(identity.key, false)
      assert.deepEqual((await hers.read('a'))?.body, bytes(1))
      assert.equal((await files.read(name))?.size, 6)
    })

    test('gives a person another limit, which holds from then on', async () => {
      const identity = await someone()
      const files = filesOf(place.address, identity)
      await admin().setLimit(identity.key, 1000)
      assert.equal((await roomAt(place.address, identity))?.limit, 1000)
      await assert.rejects(
        files.put(new Blob([new Uint8Array(1000)])),
        refusedFor('roomFull'),
      )
      await admin().setLimit(identity.key, 2000)
      await files.put(new Blob([new Uint8Array(1000)]))
      for (const limit of [-1, 1.5, 9_500_000_001]) {
        await assert.rejects(
          admin().setLimit(identity.key, limit),
          refusedWith(400),
        )
      }
    })

    test('names a person who is in, over the name their code carried, and the place is told only what is sealed', async () => {
      const code = inviteOf((await admin().makeInvite('Ana')).code)
      const identity = await identityOf(newSecret())
      await placeOf(place.address, identity).makeKnown(code)
      const name = async () => (await listed(identity))?.name
      await admin().setName(identity.key, 'Ana, the pianist')
      assert.equal(await name(), 'Ana, the pianist')
      const { people } = await adminOf(place.address, place.admin).people()
      assert.ok(people.every((one) => !('given' in one)))
      await admin().setName(identity.key, '')
      assert.equal(await name(), 'Ana')
      await assert.rejects(
        admin().setName(
          identity.key,
          crypto.getRandomValues(new Uint8Array(900)).join(),
        ),
        refusedWith(413),
      )
    })

    test('counts as scores only those, and not what syncs beside them', async () => {
      const identity = await someone()
      const hers = placeOf(place.address, identity)
      for (const id of ['a', 'book.b', 'marks.b.1', 'scan.a']) {
        await hers.write(id, bytes(1), undefined, false)
      }
      const { scores, scoreRoom } = (await listed(identity)) ?? {}
      assert.equal(scores, 1)
      assert.equal(scoreRoom?.count, 4)
    })

    test('has a change taken once: sent again as it was, it undoes nothing that was done since', async () => {
      const { key } = await someone()
      const at = Math.floor(Date.now() / 1000)
      const change = (isBlocked: boolean) =>
        askSigned(place, place.admin, 'PUT', `/v1/people/${key}`, {
          body: json({ isBlocked }),
          sent: {},
          at,
        })
      const isBlocked = async () =>
        (await admin().people()).people.find((one) => one.key === key)
          ?.isBlocked
      assert.equal((await change(true)).status, 200)
      assert.equal((await change(false)).status, 200)
      assert.equal((await change(true)).status, 409)
      assert.equal(await isBlocked(), false)
    })

    test('can’t block their own key, nor change one that is not there', async () => {
      await assert.rejects(
        admin().setBlocked(place.admin.key, true),
        refusedWith(409),
      )
      assert.equal((await listed(place.admin))?.isBlocked, false)
      const nobody = await identityOf(newSecret())
      await assert.rejects(
        admin().setBlocked(nobody.key, true),
        refusedWith(404),
      )
    })

    test('has a feature on for nobody, for themselves alone, or for everyone who is in, who are each told with what changed in their library', async () => {
      const [ana, stranger] = [await someone(), await identityOf(newSecret())]
      const told = async (who: Identity) =>
        (await placeOf(place.address, who).changes(0)).features
      assert.deepEqual(await told(ana), {})
      for (const [triedBy, isOnForAdmin, isOnForAna] of [
        ['me', true, false],
        ['everyone', true, true],
        ['nobody', false, false],
      ] as const) {
        await admin().setFeature('circle', triedBy)
        assert.deepEqual(await admin().features(), { circle: triedBy })
        assert.deepEqual(await told(place.admin), { circle: isOnForAdmin })
        assert.deepEqual(await told(ana), { circle: isOnForAna })
        assert.equal(await told(stranger), undefined)
      }
      for (const [name, said] of [
        ['circle', 'some'],
        ['circle', ''],
        ['Not a name', 'me'],
        ['__proto__', 'me'],
      ] as const) {
        const path = `/v1/features/${encodeURIComponent(name)}`
        const refused = await askSigned(place, place.admin, 'PUT', path, {
          body: new Uint8Array(new TextEncoder().encode(said)),
          sent: {},
        })
        assert.equal(refused.status, 400, `${name}: ${said}`)
      }
      assert.deepEqual(await admin().features(), { circle: 'nobody' })
    })

    test('nobody else is given the list or changes anything: a person who is in, one who is not, and one who does not sign', async () => {
      const victim = await someone()
      const waiting = inviteOf((await admin().makeInvite('Waiting')).code)
      const waitingHash = await inviteHash(waiting)
      const newHash = 'a'.repeat(64)
      const asks = [
        ['GET', '/v1/people', undefined],
        ['PUT', `/v1/people/${victim.key}`, json({ isBlocked: true })],
        ['PUT', `/v1/people/${victim.key}`, json({ limit: 1 })],
        ['PUT', `/v1/invites/${newHash}`, bytes(1)],
        ['DELETE', `/v1/invites/${waitingHash}`, undefined],
        ['GET', '/v1/features', undefined],
        ['PUT', '/v1/features/circle', bytes(...Buffer.from('everyone'))],
      ] as const
      // Seen before the list is read, so that only a change would show in it.
      await roomAt(place.address, victim)
      const before = await admin().people()
      const featuresBefore = await admin().features()
      const stranger = await identityOf(newSecret())
      for (const [method, path, body] of asks) {
        for (const other of [victim, stranger]) {
          const refused = await askSigned(place, other, method, path, {
            body,
            sent: {},
          })
          assert.equal(refused.status, 403)
          assert.deepEqual(await refused.json(), {
            error: 'Only for an admin',
            protocol: 1,
          })
        }
        const unsigned = await fetch(place.address + path, { method, body })
        assert.equal(unsigned.status, 401)
      }
      // The admin's own request, sent on for another account.
      const moved = await askSigned(
        place,
        place.admin,
        'PUT',
        `/v1/people/${victim.key}`,
        {
          body: json({ isBlocked: true }),
          sent: {},
          signedAs: { path: `/v1/people/${stranger.key}` },
        },
      )
      assert.equal(moved.status, 401)
      assert.deepEqual(await admin().people(), before)
      assert.deepEqual(await admin().features(), featuresBefore)
    })

    test('tells how much is used to nobody who is not in, nor to one who does not sign', async () => {
      const stranger = await identityOf(newSecret())
      await assert.rejects(
        roomAt(place.address, stranger),
        refusedFor('noNewKeys'),
      )
      const unsigned = await fetch(`${place.address}/v1/room`)
      assert.equal(unsigned.status, 401)
    })

    test('no request makes anyone an admin, an admin’s own included', async () => {
      const identity = await someone()
      const path = `/v1/people/${identity.key}`
      for (const said of [
        { isAdmin: true },
        { is_admin: 1 },
        { limit: '1, is_admin = 1' },
        { limit: null },
      ]) {
        for (const by of [identity, place.admin]) {
          const refused = await askSigned(place, by, 'PUT', path, {
            body: json(said),
            sent: {},
          })
          assert.equal(refused.status, by === identity ? 403 : 400)
        }
      }
      // What is said beside a change that is taken is passed over.
      await askSigned(place, place.admin, 'PUT', path, {
        body: json({ isBlocked: false, isAdmin: true }),
        sent: {},
      })
      assert.equal((await listed(identity))?.isAdmin, false)
      assert.equal((await roomAt(place.address, identity))?.isAdmin, false)
    })
  })
}

test('the names on codes are not on the server, and another admin is not told them', async (t) => {
  const folder = await newFolder()
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const code = (
    await adminOf(place.address, place.admin).makeInvite('Marmalade')
  ).code
  const other = await identityOf(newSecret())
  await placeOf(place.address, other).makeKnown(inviteOf(code))
  await markAdmin([other.key], { PLACE_DB: file })

  const { people } = await adminOf(place.address, other).people()
  const { name, invite } = people.find(({ key }) => key === other.key) ?? {}
  assert.equal(name, undefined)
  assert.notEqual(invite, undefined)
  for (const part of [file, `${file}-wal`]) {
    const held = await readFile(part, 'latin1').catch(() => '')
    for (const secret of ['Marmalade', code, inviteOf(code)]) {
      assert.equal(held.includes(secret), false)
    }
  }
})

test('a feature that one admin alone tries is off for another, who can have it for everyone', async (t) => {
  const folder = await newFolder()
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const other = await someoneAt(place)
  await markAdmin([other.key], { PLACE_DB: file })
  const first = adminOf(place.address, place.admin)
  const second = adminOf(place.address, other)
  const isOn = async (who: Identity) =>
    (await placeOf(place.address, who).changes(0)).features?.circle

  await first.setFeature('circle', 'me')
  assert.deepEqual(await second.features(), { circle: 'nobody' })
  assert.equal(await isOn(other), false)
  await second.setFeature('circle', 'everyone')
  assert.deepEqual(await first.features(), { circle: 'everyone' })
  assert.equal(await isOn(place.admin), true)
})

test('the command that marks an admin marks the first person who joined, or the one with a key, says which, and marks nobody who is not in', async (t) => {
  const folder = await newFolder()
  t.after(() => rm(folder, { recursive: true }))
  const file = join(folder, 'place.sqlite')
  const place = await startOnNode({}, file)
  t.after(() => place.stop())
  const env = { PLACE_DB: file }
  const second = await someoneAt(place)
  const third = await someoneAt(place)
  const isAdmin = async (identity: Identity) =>
    (await roomAt(place.address, identity))?.isAdmin

  const first = await markAdmin([], env)
  assert.match(first, /^The first person who joined, on \d+ \w+ \d{4}, is now/)
  assert.ok(first.includes(place.admin.key))
  assert.equal(await isAdmin(second), false)
  const said = await markAdmin([third.key], env)
  assert.match(said, /^That person, on/)
  assert.ok(said.includes(third.key))
  assert.equal(await isAdmin(third), true)
  assert.equal(await isAdmin(second), false)

  const nobody = await identityOf(newSecret())
  await assert.rejects(markAdmin([nobody.key], env), /Nobody with that key/)
  await assert.rejects(markAdmin(["x' OR 1"], env), /Not a key/)
  assert.equal(await isAdmin(second), false)
})
