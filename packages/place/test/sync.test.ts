// The rules of syncing, between devices that share one secret and a real
// place, and against a place that does not keep to the protocol.

import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { odeToJoy, type Score } from '@gakufu/core'
import {
  startOnNode,
  type TestPlace,
} from '../../../services/place/test/testPlace.ts'
import {
  identityOf,
  newSecret,
  PlaceLies,
  placeOf,
  sync,
  type Identity,
  type Local,
  type LocalLibrary,
  type Place,
  type Synced,
} from '../src/index.ts'

let running: TestPlace
before(async () => {
  running = await startOnNode({ PLACE_MOST_KEYS: '100' })
})
after(() => running.stop())

function score(id: string, title: string): Score {
  return { ...odeToJoy(), id, title }
}

// A device: a library in memory that keeps the rules a browser's keeps, and
// what its owner does on it.
function device(
  identity: Identity,
  place: Place = placeOf(running.address, identity),
) {
  const stored = new Map<string, Local>()
  const open = new Set<string>()
  let since = 0
  let clock = 0
  const isAsSeen = (seen: Local | undefined) =>
    stored.get(seen?.id ?? '')?.updated === seen?.updated
  const library: LocalLibrary = {
    list: async () => [...stored.values()],
    isOpen: (id) => open.has(id),
    async take(id, taken, rev, seen) {
      if (seen ? !isAsSeen(seen) : stored.has(id)) return false
      const kept = taken ?? seen?.score
      if (!kept) return false
      stored.set(id, {
        id,
        score: kept,
        isDeleted: !taken,
        rev,
        isChanged: false,
        updated: (clock += 1),
      })
      return true
    },
    async standOn(seen, rev, isSent) {
      const now = stored.get(seen.id)
      if (!now) return false
      const isChanged = !isSent || !isAsSeen(seen)
      stored.set(seen.id, { ...now, rev, isChanged })
      return true
    },
    async add(added) {
      if (stored.has(added.id)) return
      library.take(added.id, added, 0, undefined)
      const now = stored.get(added.id)
      if (now) stored.set(added.id, { ...now, rev: undefined, isChanged: true })
    },
  }
  function change(id: string, changed: Partial<Local>): void {
    const now = stored.get(id)
    if (!now) throw new Error(`No score ${id}`)
    stored.set(id, {
      ...now,
      ...changed,
      isChanged: true,
      updated: (clock += 1),
    })
  }
  return {
    open,
    save(saved: Score): void {
      if (stored.has(saved.id)) return change(saved.id, { score: saved })
      library.add(saved)
    },
    delete: (id: string) => change(id, { isDeleted: true }),
    putBack: (id: string) => change(id, { isDeleted: false }),
    async sync(): Promise<Synced> {
      const synced = await sync(place, library, identity.sealing, since)
      since = synced.since
      return synced
    },
    // Each score's title and the revision it stands on, in order.
    scores: () =>
      [...stored.values()]
        .filter(({ isDeleted }) => !isDeleted)
        .map(({ score: { title }, rev }) => `${title} @${rev}`)
        .toSorted(),
    deleted: () =>
      [...stored.values()]
        .filter(({ isDeleted }) => isDeleted)
        .map(({ score: { title } }) => title),
  }
}

async function twoDevices() {
  const identity = await identityOf(newSecret())
  return { identity, phone: device(identity), desk: device(identity) }
}

test('a score made on one device is on the other once each has synced, and an edit follows it', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  assert.deepEqual(await phone.sync(), { since: 0, copies: 0, waiting: 0 })
  assert.deepEqual(await desk.sync(), { since: 1, copies: 0, waiting: 0 })
  assert.deepEqual(desk.scores(), ['Aria @1'])

  desk.save(score('a', 'Aria in G'))
  await desk.sync()
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Aria in G @2'])
})

test('a score edited on two devices while apart becomes two scores on both, with neither edit lost', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()

  phone.save(score('a', 'Aria, on the phone'))
  desk.save(score('a', 'Aria, at the desk'))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { since: 2, copies: 1, waiting: 0 })
  assert.deepEqual(desk.scores(), [
    'Aria, at the desk @3',
    'Aria, on the phone (from another device) @1',
  ])
  await phone.sync()
  assert.deepEqual(phone.scores(), desk.scores())
  assert.deepEqual(await desk.sync(), { since: 4, copies: 0, waiting: 0 })
})

test('the same score brought to two devices before either synced stays one score', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  desk.save(score('a', 'Aria'))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { since: 1, copies: 0, waiting: 0 })
  assert.deepEqual(desk.scores(), ['Aria @1'])
})

test('a score deleted on one device is deleted on the other', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  phone.delete('a')
  await phone.sync()
  await desk.sync()
  assert.deepEqual(desk.scores(), [])
  assert.deepEqual(desk.deleted(), ['Aria'])
})

test('a deleted score that is put back is on the other device again', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  phone.delete('a')
  await phone.sync()
  await desk.sync()
  phone.putBack('a')
  await phone.sync()
  await desk.sync()
  assert.deepEqual(phone.scores(), ['Aria @3'])
  assert.deepEqual(desk.scores(), ['Aria @3'])
  assert.deepEqual(desk.deleted(), [])
})

test('an edit outlives a deletion made on another device meanwhile, whichever syncs first', async () => {
  // The edit is revision 2 where it reaches the place first, and 3 where it
  // is written over the deletion.
  for (const [order, kept] of [
    [['phone', 'desk'], 'Aria, edited @3'],
    [['desk', 'phone'], 'Aria, edited @2'],
  ] as const) {
    const devices = await twoDevices()
    const { phone, desk } = devices
    phone.save(score('a', 'Aria'))
    await phone.sync()
    await desk.sync()
    phone.delete('a')
    desk.save(score('a', 'Aria, edited'))
    for (const name of [...order, ...order]) await devices[name].sync()
    assert.deepEqual(phone.scores(), [kept])
    assert.deepEqual(desk.scores(), [kept])
  }
})

test('a score that is open is left as it is, and the place’s change waits until it is closed', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  await desk.sync()
  phone.save(score('a', 'Aria in G'))
  phone.save(score('b', 'Bourrée in E'))
  await phone.sync()

  desk.open.add('a')
  assert.deepEqual(await desk.sync(), { since: 2, copies: 0, waiting: 1 })
  assert.deepEqual(desk.scores(), ['Aria @1', 'Bourrée in E @2'])
  desk.open.delete('a')
  assert.deepEqual(await desk.sync(), { since: 4, copies: 0, waiting: 0 })
  assert.deepEqual(desk.scores(), ['Aria in G @2', 'Bourrée in E @2'])
})

test('a place with no room for a score leaves the library as it is and says why', async () => {
  const small = await startOnNode({ PLACE_SCORE_BYTES: '100' })
  const identity = await identityOf(newSecret())
  const phone = device(identity, placeOf(small.address, identity))
  phone.save(score('a', 'Aria'))
  assert.deepEqual(await phone.sync(), {
    since: 0,
    copies: 0,
    waiting: 0,
    refused: 'tooLarge',
  })
  assert.deepEqual(phone.scores(), ['Aria @undefined'])
  await small.stop()
})

// A place that keeps to the protocol but for what `lie` puts in its place.
function lying(identity: Identity, lie: (honest: Place) => Partial<Place>) {
  const honest = placeOf(running.address, identity)
  return { ...honest, ...lie(honest) }
}

test('a place that hands out another score, an earlier revision, or a deletion nobody made is found out, and none of it is taken', async () => {
  const identity = await identityOf(newSecret())
  const phone = device(identity)
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  const honest = placeOf(running.address, identity)
  const first = await honest.read('a')
  assert.ok(first)
  phone.save(score('a', 'Aria in G'))
  await phone.sync()

  // Each lie, with what an honest answer before it had already brought.
  const lies: [(honest: Place) => Partial<Place>, string[]][] = [
    // Another score's bytes under this one's name.
    [
      ({ read }) => ({ read: (id) => read(id === 'a' ? 'b' : id) }),
      ['Bourrée @1'],
    ],
    // What the score held a revision ago, as its latest.
    [
      ({ read }) => ({
        read: async (id) => (id === 'a' ? { ...first, rev: 2 } : read(id)),
      }),
      ['Bourrée @1'],
    ],
    // A deletion, made of a score's bytes.
    [
      ({ changes }) => ({
        changes: async (since) => {
          const listed = await changes(since)
          return {
            ...listed,
            changes: listed.changes.map((change) => ({
              ...change,
              deleted: true,
            })),
          }
        },
        read: async () => ({ ...first, rev: 2, isDeleted: true }),
      }),
      [],
    ],
    // A score that the place says it never had.
    [
      ({ read }) => ({
        read: async (id) => (id === 'a' ? undefined : read(id)),
      }),
      ['Bourrée @1'],
    ],
  ]
  for (const [lie, brought] of lies) {
    const desk = device(identity, lying(identity, lie))
    await assert.rejects(desk.sync(), PlaceLies)
    assert.deepEqual(desk.scores(), brought)
    assert.deepEqual(desk.deleted(), [])
  }
})

test('a place that goes back to an earlier revision of a score is found out, and the score stays', async () => {
  const identity = await identityOf(newSecret())
  const honest = placeOf(running.address, identity)
  let isLying = false
  const phone = device(
    identity,
    lying(identity, ({ changes }) => ({
      changes: async (since) =>
        isLying
          ? { changes: [{ id: 'a', rev: 1, seq: 9, deleted: false }], seq: 9 }
          : changes(since),
    })),
  )
  phone.save(score('a', 'Aria'))
  await phone.sync()
  phone.save(score('a', 'Aria in G'))
  await phone.sync()
  assert.equal((await honest.read('a'))?.rev, 2)

  isLying = true
  await assert.rejects(phone.sync(), PlaceLies)
  assert.deepEqual(phone.scores(), ['Aria in G @2'])
})
