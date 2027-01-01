// The rules of syncing, between devices that share one secret and a real
// place, and against a place that does not keep to the protocol. A device
// here keeps its scores in memory, and every record in it is made by the
// same rules as in the browser's library.

import assert from 'node:assert/strict'
import { after, before, test, type TestContext } from 'node:test'
import {
  isCompared,
  NewerFileError,
  odeToJoy,
  SCHEMA_VERSION,
  scoreFromFile,
  scoreToFile,
  setArpeggio,
  setBreak,
  setCompared,
  setDynamic,
  setGlissando,
  setGraceNotes,
  setMeasureMeta,
  setOrnament,
  setSound,
  setTremolo,
  setTremoloToNext,
  setWords,
  shiftSteps,
  toggleArticulation,
  type Score,
} from '@gakufu/core'
import {
  DeviceError,
  nothingFound,
  PlaceError,
  PlaceLies,
  placeOf,
  sync,
  type Found,
  type Held,
  type Identity,
  type LocalLibrary,
  type NoteReached,
  type Place,
  type Reached,
  Refusals,
  type Synced,
} from '@gakufu/place'
import type { PagesPiece } from '@gakufu/pages'
import { readSong, withFields, type Song } from '@gakufu/song'
import {
  someoneAt,
  startOnNode,
  type TestPlace,
} from '../../../services/place/test/testPlace.ts'
import { seal, unseal } from '../../../packages/place/src/sealing.ts'
import {
  added,
  isSample,
  joined,
  localGone,
  localOf,
  readAsSeen,
  sendingNoted,
  stoodOn,
  taken,
  waitingNoted,
} from '../src/place/records.ts'
import {
  deletedNow,
  goneOf,
  isInStep,
  isKeptAtPlace,
  isToBeTold,
  listingOf,
  putBack,
  storedNew,
  storedPiece,
  storedSong,
  type Entry,
  type Gone,
  type Kept,
  type Left,
  type Noted,
} from '../src/stored.ts'

let running: TestPlace
before(async () => {
  running = await startOnNode()
})
after(() => running.stop())

function score(id: string, title: string): Score {
  return { ...odeToJoy(), id, title }
}

// Which measures of a score are ticked as compared with its page.
function ticked(one: Score | undefined): number[] {
  return (one?.measures ?? []).flatMap((_, measure) =>
    one && isCompared(one, measure) ? [measure] : [],
  )
}

// A device: a library in memory, and what its owner does on it.
function device(
  identity: Identity,
  place: Place = placeOf(running.address, identity),
) {
  const stored = new Map<string, Kept>()
  const noted = new Map<string, Noted>()
  const open = new Set<string>()
  // The titles of the scores there is no room to store here.
  const tooLong = new Set<string>()
  let reached: Reached = { since: 0, store: undefined }
  // What a sync that was cut short had found, for the one after it.
  let unfinished: Found | undefined
  const refusals = new Refusals()
  const unstored = new Map<string, Held>()
  const entry = (id: string): Entry => ({
    stored: stored.get(id),
    noted: noted.get(id),
  })
  // Writes what syncing leaves as the browser's storage does: the records
  // it gives, and nothing where it gives none.
  function write(id: string, change: (now: Entry) => Left | undefined) {
    const left = change(entry(id))
    if (left?.stored && tooLong.has(left.stored.title)) {
      throw new DOMException('No room', 'QuotaExceededError')
    }
    if (left?.stored) stored.set(left.stored.id, left.stored)
    if (left?.noted) noted.set(id, left.noted)
    return left !== undefined
  }
  // Changes a record as its owner does, which leaves what is noted of it.
  function change(id: string, changed: (now: Kept) => Kept): void {
    const now = stored.get(id)
    if (now) stored.set(id, changed(now))
  }
  const library: LocalLibrary = {
    list: async () => [
      ...[...stored.values()].map((one) =>
        localOf(
          listingOf(one),
          noted.get(one.id),
          'score' in one && isSample(one.score),
        ),
      ),
      ...[...noted.values()]
        .filter(
          (one): one is Gone => one.gone !== undefined && !stored.has(one.id),
        )
        .map(localGone),
    ],
    read: async (seen) => readAsSeen(stored.get(seen.id), seen),
    take: async (id, kept, rev, seen, as) =>
      !open.has(id) && write(id, (now) => taken(now, id, kept, rev, seen, as)),
    standOn: async (seen, rev, isSent) =>
      write(seen.id, (now) => stoodOn(now, seen, rev, isSent)),
    noteSending: async (seen, sending) =>
      write(seen.id, (now) => sendingNoted(now, seen, sending)),
    async noteWaiting(id, rev) {
      write(id, (now) => waitingNoted(now, rev))
    },
    async add(id, kept) {
      write(id, (now) => added(now, id, kept, `${id} again`))
    },
    join: async (seen, theirs, base, rev) =>
      write(seen.id, (now) => joined(now, seen, theirs, base, rev)),
    noteFilesLacking: async () => assert.fail('No score names a file'),
    forget: async () => noted.clear(),
  }
  // Clears a deleted score, as the browser's library does.
  function clear(id: string, isForGood: boolean): void {
    const now = stored.get(id)
    if (now?.deleted === undefined) return
    const { deleted } = now
    const gone = goneOf({ ...now, deleted }, noted.get(id), isForGood)
    stored.delete(id)
    if (gone) noted.set(id, gone)
    else noted.delete(id)
  }
  return {
    open,
    tooLong,
    scoreOf(id: string): Score | undefined {
      const one = stored.get(id)
      return one && 'score' in one ? one.score : undefined
    },
    songOf(id: string): Song | undefined {
      const one = stored.get(id)
      return one && 'song' in one ? one.song : undefined
    },
    pieceOf(id: string): PagesPiece | undefined {
      const one = stored.get(id)
      return one && 'piece' in one ? one.piece : undefined
    },
    idOf: (title: string) =>
      [...stored.values()].find((one) => one.title === title)?.id ?? '',
    isToBeTold: (id: string) => isToBeTold(entry(id)),
    isKept: (id: string) => isKeptAtPlace(entry(id)),
    save: (saved: Score) => stored.set(saved.id, storedNew(saved)),
    savePiece: (saved: PagesPiece) =>
      stored.set(saved.id, storedPiece(saved, 1)),
    saveSong: (saved: Song) => stored.set(saved.id, storedSong(saved)),
    delete: (id: string) => change(id, deletedNow),
    putBack: (id: string) => change(id, putBack),
    deleteForGood: (id: string) => clear(id, true),
    // What leaving a place does here: no score is tied to it any longer.
    async leave(): Promise<void> {
      await library.forget()
      reached = { since: 0, store: undefined }
    },
    // Syncs, or with `isAsking` only asks, and resolves with what that did
    // and the change number it came to.
    async sync(isAsking = false): Promise<Synced & { since: number }> {
      const note: NoteReached = async (now) => {
        reached = now
      }
      const found = unfinished ?? nothingFound()
      unfinished = found
      const { sealing } = identity
      const did = await sync({
        place,
        library,
        sealing,
        reached,
        note,
        found,
        refusals,
        unstored,
        isAsking,
        stopped: new AbortController().signal,
      })
      unfinished = undefined
      for (const [id, { isToBeCleared }] of noted) {
        if (isToBeCleared && !isToBeTold(entry(id))) clear(id, false)
      }
      return { since: reached.since, ...did }
    },
    // Each score's title and the revision it stands on, in order, with a
    // star on one the place is still to be told of.
    scores: () =>
      [...stored.values()]
        .filter(({ deleted }) => deleted === undefined)
        .map(({ id, title }) => {
          const { rev } = noted.get(id) ?? {}
          const isToBeTold = rev !== undefined && !isInStep(entry(id))
          return `${title} @${rev}${isToBeTold ? '*' : ''}`
        })
        .toSorted(),
    deleted: () =>
      [...stored.values()]
        .filter(({ deleted }) => deleted !== undefined)
        .map(({ title }) => title),
  }
}

// What a place holds of a score, opened with its owner's key.
async function held(
  identity: Identity,
  id: string,
  place = placeOf(running.address, identity),
): Promise<string> {
  const latest = await place.read(id)
  if (!latest) return 'nothing'
  const { rev, isDeleted, body } = latest
  if (isDeleted) return `deleted @${rev}`
  const text = await unseal(identity.sealing, { id, rev, kind: 'score' }, body)
  const file = text.slice(text.indexOf('\n') + 1)
  return `${scoreFromFile(file, id).title} @${rev}`
}

// What a sync that had nothing to say of resolves with, but for `since`.
const QUIET = {
  copies: 0,
  waiting: 0,
  unsent: 0,
  held: 0,
  wrong: [],
  newer: [],
}
// Why a place takes nothing of a score that is too large for it.
const TOO_LARGE = new PlaceError('Too large for this place', 413)
// Why a device with no room stores nothing of a score with that title.
const noRoomFor = (title: string | undefined) =>
  new DeviceError(new DOMException('No room', 'QuotaExceededError'), title)

async function twoDevices() {
  const identity = await someoneAt(running)
  return { identity, phone: device(identity), desk: device(identity) }
}

test('a score made on one device is on the other once each has synced, and an edit follows it', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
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
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 2, copies: 1 })
  assert.deepEqual(desk.scores(), [
    'Aria, at the desk @3',
    'Aria, on the phone (from another device) @1',
  ])
  await phone.sync()
  assert.deepEqual(phone.scores(), desk.scores())
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 4 })
})

test('a score whose measures were compared on two devices while apart stays one score on both, with the ticks of each', async () => {
  const { phone, desk } = await twoDevices()
  const aria = score('a', 'Aria')
  phone.save(setCompared(aria, [0], true))
  await phone.sync()
  await desk.sync()

  phone.save(setCompared(aria, [0, 1, 2], true))
  desk.save(setCompared(aria, [0, 5], true))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 2 })
  await phone.sync()
  for (const device of [phone, desk]) {
    assert.deepEqual(device.scores(), ['Aria @3'])
    assert.deepEqual(ticked(device.scoreOf('a')), [0, 1, 2, 5])
  }
})

test('a score compared on one device and edited on another meanwhile has the edit and the ticks of what it left', async () => {
  const { phone, desk } = await twoDevices()
  const aria = score('a', 'Aria')
  phone.save(aria)
  await phone.sync()
  await desk.sync()

  phone.save(setCompared(aria, [1, 2], true))
  const note = { part: 0, staff: 0, measure: 2, voice: 0, event: 0 }
  desk.save(shiftSteps(aria, [note], 1))
  await desk.sync()
  await phone.sync()
  await desk.sync()
  assert.deepEqual(phone.scores(), ['Aria @3'])
  assert.deepEqual(desk.scores(), ['Aria @3'])
  assert.deepEqual(ticked(desk.scoreOf('a')), [1])
  assert.deepEqual(ticked(phone.scoreOf('a')), [1])
})

test('a score that is open waits for the ticks of another device, and neither loses its own', async () => {
  const { phone, desk } = await twoDevices()
  const aria = score('a', 'Aria')
  phone.save(aria)
  await phone.sync()
  await desk.sync()

  phone.save(setCompared(aria, [1], true))
  await phone.sync()
  desk.open.add('a')
  desk.save(setCompared(aria, [2], true))
  const { waiting, copies } = await desk.sync()
  assert.deepEqual({ waiting, copies }, { waiting: 1, copies: 0 })
  assert.deepEqual(ticked(desk.scoreOf('a')), [2])
  desk.open.delete('a')
  await desk.sync()
  await phone.sync()
  assert.deepEqual(ticked(desk.scoreOf('a')), [1, 2])
  assert.deepEqual(ticked(phone.scoreOf('a')), [1, 2])
})

test('the same score brought to two devices before either synced stays one score', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  desk.save(score('a', 'Aria'))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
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
  assert.equal(desk.isKept('a'), true)
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 2, waiting: 1 })
  assert.deepEqual(desk.scores(), ['Aria @1', 'Bourrée in E @2'])
  // It is known not to be the latest, so nothing says that it is kept.
  assert.equal(desk.isKept('a'), false)
  desk.open.delete('a')
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 4 })
  assert.equal(desk.isKept('a'), true)
  assert.deepEqual(desk.scores(), ['Aria in G @2', 'Bourrée in E @2'])
})

test('a place that is only asked is sent nothing, and what it has is taken: an edit of its own keeps a score two', async () => {
  const { identity, phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  await desk.sync()
  phone.save(score('a', 'Aria in G'))
  phone.save(score('b', 'Bourrée, on the phone'))
  await phone.sync()

  desk.save(score('b', 'Bourrée, at the desk'))
  desk.save(score('c', 'Courante'))
  assert.deepEqual(await desk.sync(true), {
    ...QUIET,
    since: 4,
    copies: 1,
    unsent: 3,
  })
  assert.deepEqual(desk.scores(), [
    'Aria in G @2',
    'Bourrée, at the desk @2*',
    'Bourrée, on the phone (from another device) @undefined',
    'Courante @undefined',
  ])
  assert.equal(await held(identity, 'c'), 'nothing')
})

test('a score that is open and was edited there becomes two, and nothing waits for it to be closed', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  phone.save(score('a', 'Aria, on the phone'))
  await phone.sync()

  desk.open.add('a')
  desk.save(score('a', 'Aria, at the desk'))
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 2, copies: 1 })
  assert.deepEqual(desk.scores(), [
    'Aria, at the desk @3',
    'Aria, on the phone (from another device) @1',
  ])
})

test('a place with no room for a score leaves the library as it is and says why', async (t) => {
  const small = await startOnNode({ PLACE_SCORE_BYTES: '100' })
  t.after(() => small.stop())
  const identity = await someoneAt(small)
  const phone = device(identity, placeOf(small.address, identity))
  phone.save(score('a', 'Aria'))
  assert.deepEqual(await phone.sync(), {
    ...QUIET,
    since: 0,
    refused: { id: 'a', why: TOO_LARGE },
  })
  assert.deepEqual(phone.scores(), ['Aria @undefined'])
})

// A place that keeps to the protocol but for what `other` puts in its place.
function otherwise(
  identity: Identity,
  other: (honest: Place) => Partial<Place>,
): Place {
  const honest = placeOf(running.address, identity)
  return { ...honest, ...other(honest) }
}

// A place where each of `then` happens while a write is on its way, in
// order: the place has taken the write, and the device has not had the
// answer.
function whileSending(identity: Identity, then: (() => void)[]): Place {
  return otherwise(identity, ({ write }) => ({
    async write(...sent) {
      await write(...sent)
      then.shift()?.()
    },
  }))
}

test('a score deleted while it is being sent is deleted at the place too, and a deleted one put back while its deletion is being sent is there again', async () => {
  const identity = await someoneAt(running)
  const phone = device(
    identity,
    whileSending(identity, [() => phone.delete('a'), () => phone.putBack('a')]),
  )
  phone.save(score('a', 'Aria'))
  await phone.sync()
  // Put back, it is not said to be kept while the place has its deletion.
  assert.deepEqual(phone.scores(), ['Aria @2*'])
  assert.equal(await held(identity, 'a'), 'deleted @2')
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Aria @3'])
  assert.equal(await held(identity, 'a'), 'Aria @3')

  const tablet = device(
    identity,
    whileSending(identity, [() => tablet.delete('b')]),
  )
  tablet.save(score('b', 'Bourrée'))
  await tablet.sync()
  assert.deepEqual(tablet.deleted(), ['Bourrée'])
  assert.equal(await held(identity, 'b'), 'deleted @2')
})

test('a score edited while another is being sent is sent once, as it was edited', async () => {
  const identity = await someoneAt(running)
  const sent: string[] = []
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(...written) {
        sent.push(written[0])
        if (sent.length === 1) phone.save(score('b', 'Bourrée in G'))
        await write(...written)
      },
    })),
  )
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })
  assert.deepEqual(sent, ['a', 'b'])
  assert.deepEqual(phone.scores(), ['Aria @1', 'Bourrée in G @1'])
  assert.equal(await held(identity, 'b'), 'Bourrée in G @1')
})

test('a new score whose first write got no answer, deleted before the next sync, is still to be told of until it is deleted at the place too', async () => {
  const identity = await someoneAt(running)
  for (const isReached of [true, false]) {
    let isLosing = true
    const id = isReached ? 'reached' : 'never reached'
    const phone = device(
      identity,
      otherwise(identity, ({ write }) => ({
        async write(...sent) {
          if (isReached || !isLosing) await write(...sent)
          if (isLosing) throw new PlaceError('The place was not reached')
        },
      })),
    )
    phone.save(score(id, 'Aria'))
    await assert.rejects(phone.sync(), PlaceError)
    phone.delete(id)
    assert.equal(phone.isToBeTold(id), true)

    isLosing = false
    await phone.sync()
    assert.equal(phone.isToBeTold(id), false)
    assert.deepEqual(phone.scores(), [])
    assert.equal(await held(identity, id), isReached ? 'deleted @2' : 'nothing')
  }
})

test('a score deleted for good before the place was told of it is deleted there with the next sync, and does not come back', async () => {
  const { identity, phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()

  phone.delete('a')
  phone.deleteForGood('a')
  assert.equal(phone.scoreOf('a'), undefined)
  assert.equal(phone.isToBeTold('a'), true)
  await phone.sync()
  assert.equal(phone.isToBeTold('a'), false)
  assert.equal(await held(identity, 'a'), 'deleted @2')
  for (const one of [desk, phone]) {
    await one.sync()
    assert.deepEqual([one.scores(), one.deleted()], [[], []])
  }
})

test('a score deleted for good goes from the trash of every other device, whether it was deleted there too or not', async () => {
  for (const isDeletedThereToo of [false, true]) {
    const { identity, phone, desk } = await twoDevices()
    phone.save(score('a', 'Aria'))
    await phone.sync()
    await desk.sync()
    phone.delete('a')
    if (isDeletedThereToo) desk.delete('a')
    await desk.sync()
    await phone.sync()
    await desk.sync()
    assert.deepEqual(desk.deleted(), ['Aria'])

    phone.deleteForGood('a')
    await phone.sync()
    assert.deepEqual(await desk.sync(), { ...QUIET, since: 3 })
    assert.deepEqual([desk.scores(), desk.deleted()], [[], []])
    assert.equal(desk.isToBeTold('a'), false)
    assert.deepEqual(await phone.sync(), { ...QUIET, since: 3 })
    assert.equal(await held(identity, 'a'), 'deleted @3')
  }
})

test('a score that was open when another device deleted it for good is there until it is closed', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  desk.open.add('a')
  phone.delete('a')
  phone.deleteForGood('a')
  await phone.sync()
  await desk.sync()
  assert.deepEqual(desk.scores(), ['Aria @1'])
  desk.open.clear()
  await desk.sync()
  assert.deepEqual([desk.scores(), desk.deleted()], [[], []])
})

test('a device that changed a score after it was deleted keeps it when another deletes it for good, and that one has it again', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  phone.delete('a')
  await phone.sync()
  await desk.sync()
  desk.putBack('a')
  desk.save(score('a', 'Aria in G'))

  phone.deleteForGood('a')
  await phone.sync()
  await desk.sync()
  await phone.sync()
  for (const one of [desk, phone]) {
    assert.deepEqual([one.scores(), one.deleted()], [['Aria in G @4'], []])
  }
  // It is in the trash of both as any other is, once it is deleted again.
  phone.delete('a')
  await phone.sync()
  await desk.sync()
  assert.deepEqual(desk.deleted(), ['Aria in G'])
})

test('a score deleted for good whose last write got no answer is deleted at the place, whether that write was the score or its deletion', async () => {
  for (const isDeletionLost of [false, true]) {
    const identity = await someoneAt(running)
    let isLosing = !isDeletionLost
    const phone = device(
      identity,
      otherwise(identity, ({ write }) => ({
        async write(...sent) {
          await write(...sent)
          if (isLosing) throw new PlaceError('The place was not reached')
        },
      })),
    )
    phone.save(score('a', 'Aria'))
    if (isDeletionLost) {
      await phone.sync()
      phone.delete('a')
      isLosing = true
    }
    await assert.rejects(phone.sync(), PlaceError)
    if (!isDeletionLost) phone.delete('a')
    phone.deleteForGood('a')

    isLosing = false
    await phone.sync()
    assert.equal(phone.isToBeTold('a'), false)
    assert.deepEqual([phone.scores(), phone.deleted()], [[], []])
    // That it is for good is told once the deletion before it was.
    const rev = isDeletionLost ? 3 : 2
    assert.equal(await held(identity, 'a'), `deleted @${rev}`)
  }
})

test('a score deleted for good while it is being sent is deleted at the place too, and one stored again before the place was told is there as it is then', async () => {
  const identity = await someoneAt(running)
  const phone = device(
    identity,
    whileSending(identity, [
      () => {
        phone.delete('a')
        phone.deleteForGood('a')
      },
    ]),
  )
  phone.save(score('a', 'Aria'))
  await phone.sync()
  assert.equal(await held(identity, 'a'), 'deleted @2')

  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  phone.delete('b')
  phone.deleteForGood('b')
  // As a tab does that still has it open.
  phone.save(score('b', 'Bourrée in G'))
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Bourrée in G @2'])
  assert.equal(await held(identity, 'b'), 'Bourrée in G @2')
})

test('an edit made on another device outlives a deletion for good, whether the place was told of the deletion before or not', async () => {
  for (const isToldFirst of [true, false]) {
    const { identity, phone, desk } = await twoDevices()
    phone.save(score('a', 'Aria'))
    await phone.sync()
    await desk.sync()

    phone.delete('a')
    phone.deleteForGood('a')
    desk.save(score('a', 'Aria in G'))
    for (const one of isToldFirst ? [phone, desk] : [desk, phone]) {
      await one.sync()
    }
    await phone.sync()
    const rev = isToldFirst ? 3 : 2
    assert.equal(await held(identity, 'a'), `Aria in G @${rev}`)
    assert.deepEqual(phone.scores(), [`Aria in G @${rev}`])
  }
})

test('a second score that was made of another device’s edit and deleted for good is made again for the same edit, as a score of its own', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(score('a', 'Aria'))
  await phone.sync()
  await desk.sync()
  // The desk's edit, made while the phone made one too.
  async function editApart(ofPhone: string): Promise<void> {
    desk.save(score('a', 'Aria in G'))
    phone.save(score('a', ofPhone))
    for (const one of [desk, phone]) await one.sync()
  }
  const second = 'Aria in G (from another device)'
  await editApart('Aria in D')
  assert.deepEqual(phone.scores(), ['Aria in D @3', `${second} @1`])
  await desk.sync()

  const id = phone.idOf(second)
  phone.delete(id)
  phone.deleteForGood(id)
  await editApart('Aria in F')
  assert.deepEqual(phone.scores(), ['Aria in F @5', `${second} @1`])
  await desk.sync()
  assert.deepEqual(desk.deleted(), [])
  assert.deepEqual(desk.scores(), ['Aria in F @5', `${second} @1`])
})

test('a score whose write reached the place but whose answer was lost stays one score, edited again or not', async () => {
  const identity = await someoneAt(running)
  let isLosing = false
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(...sent) {
        await write(...sent)
        if (isLosing) throw new PlaceError('The place was not reached')
      },
    })),
  )
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()

  isLosing = true
  phone.save(score('a', 'Aria in G'))
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(phone.scores(), ['Aria in G @1*', 'Bourrée @1'])
  phone.save(score('b', 'Bourrée in E'))
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(phone.scores(), ['Aria in G @2', 'Bourrée in E @1*'])

  isLosing = false
  phone.save(score('b', 'Bourrée in A'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 4 })
  assert.deepEqual(phone.scores(), ['Aria in G @2', 'Bourrée in A @3'])
  assert.equal(await held(identity, 'a'), 'Aria in G @2')
  assert.equal(await held(identity, 'b'), 'Bourrée in A @3')
})

test('a write whose answer was lost, and that another device has since written over, is known for this device’s own: the newer score is taken, and no second one is made', async () => {
  const identity = await someoneAt(running)
  let isLosing = false
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(...sent) {
        await write(...sent)
        if (isLosing) throw new PlaceError('The place was not reached')
      },
    })),
  )
  const desk = device(identity)
  phone.save(score('a', 'Aria'))
  await phone.sync()
  isLosing = true
  phone.save(score('a', 'Aria in G'))
  await assert.rejects(phone.sync(), PlaceError)
  isLosing = false

  await desk.sync()
  desk.save(score('a', 'Aria in A'))
  await desk.sync()
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 3 })
  assert.deepEqual(phone.scores(), ['Aria in A @3'])
})

test('a write that never reached the place is sent again, for a new score and for an edit', async () => {
  const identity = await someoneAt(running)
  let isDown = true
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(...sent) {
        if (isDown) throw new PlaceError('The place was not reached')
        await write(...sent)
      },
    })),
  )
  phone.save(score('a', 'Aria'))
  await assert.rejects(phone.sync(), PlaceError)
  isDown = false
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })
  assert.deepEqual(phone.scores(), ['Aria @1'])

  isDown = true
  phone.save(score('a', 'Aria in G'))
  await assert.rejects(phone.sync(), PlaceError)
  isDown = false
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Aria in G @2'])
  assert.equal(await held(identity, 'a'), 'Aria in G @2')
})

// A place for one test, which knows the person and has nothing of theirs.
async function anotherPlace(
  t: TestContext,
  identity: Identity,
): Promise<string> {
  const place = await startOnNode()
  t.after(() => place.stop())
  await someoneAt(place, identity)
  return place.address
}

// A place that is whichever `address` gives when it is asked.
function placeAt(identity: Identity, address: () => string): Place {
  const now = () => placeOf(address(), identity)
  return {
    changes: (since) => now().changes(since),
    read: (id) => now().read(id),
    write: (...sent) => now().write(...sent),
  }
}

test('a second copy is made at a second place too, where the revisions begin again', async (t) => {
  const identity = await someoneAt(running)
  let address = running.address
  const desk = device(
    identity,
    placeAt(identity, () => address),
  )
  const phone = device(identity)
  phone.save(score('a', 'Aria, on the phone'))
  await phone.sync()
  desk.save(score('a', 'Aria, at the desk'))
  await desk.sync()

  await desk.leave()
  address = await anotherPlace(t, identity)
  const tablet = device(identity, placeOf(address, identity))
  tablet.save(score('a', 'Aria, on the tablet'))
  await tablet.sync()
  desk.save(score('a', 'Aria, at home'))
  await desk.sync()
  assert.deepEqual(desk.scores(), [
    'Aria, at home @2',
    'Aria, on the phone (from another device) @1',
    'Aria, on the tablet (from another device) @1',
  ])
})

test('a place that has lost what it had is given every score again, and none is said to be kept that it does not have', async (t) => {
  const identity = await someoneAt(running)
  let address = running.address
  const phone = device(
    identity,
    placeAt(identity, () => address),
  )
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  phone.save(score('a', 'Aria in G'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 2 })

  address = await anotherPlace(t, identity)
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })
  assert.deepEqual(phone.scores(), ['Aria in G @1', 'Bourrée @1'])
  const there = placeOf(address, identity)
  assert.equal(await held(identity, 'a', there), 'Aria in G @1')
  assert.equal(await held(identity, 'b', there), 'Bourrée @1')
})

test('a store that was lost, made again, and filled by another device is met anew: what only this device had is sent again, and a score both have changed becomes two', async (t) => {
  const identity = await someoneAt(running)
  let address = running.address
  const phone = device(
    identity,
    placeAt(identity, () => address),
  )
  phone.save(score('a', 'Aria'))
  phone.save(score('only', 'Only on the phone'))
  await phone.sync()
  for (const title of ['Aria in G', 'Aria in A']) {
    phone.save(score('a', title))
    await phone.sync()
  }
  assert.deepEqual(phone.scores(), ['Aria in A @3', 'Only on the phone @1'])

  // The same address answers from a new store, where the desk has brought
  // the score to the same revision, with as many changes as there were.
  address = await anotherPlace(t, identity)
  const desk = device(identity, placeOf(address, identity))
  for (const title of [
    'Aria',
    'Aria, at the desk',
    'Aria, at the desk again',
  ]) {
    desk.save(score('a', title))
    await desk.sync()
  }
  desk.save(score('d', 'Desk’s own'))
  await desk.sync()

  assert.deepEqual(await phone.sync(), { ...QUIET, since: 4, copies: 1 })
  assert.deepEqual(phone.scores(), [
    'Aria in A @4',
    'Aria, at the desk again (from another device) @1',
    'Desk’s own @1',
    'Only on the phone @1',
  ])
  const there = placeOf(address, identity)
  assert.equal(await held(identity, 'only', there), 'Only on the phone @1')
  assert.equal(await held(identity, 'a', there), 'Aria in A @4')
})

// A place that is whichever `address` gives, and is reached only as many
// times as `turn.left` says, as by a sync whose turn then ends. `asked` is
// what it was asked: the change number a list was asked from, or the id of
// a score that was read or written.
function placeInTurns(identity: Identity, address: () => string) {
  const honest = placeAt(identity, address)
  const turn = { left: 0 }
  const asked: (number | string)[] = []
  function inTurn<T>(what: number | string, ask: () => Promise<T>): Promise<T> {
    if (turn.left === 0) throw new PlaceError('The turn is over')
    turn.left -= 1
    asked.push(what)
    return ask()
  }
  const place: Place = {
    changes: async (since) => inTurn(since, () => honest.changes(since)),
    read: async (id) => inTurn(id, () => honest.read(id)),
    write: async (id, ...sent) => inTurn(id, () => honest.write(id, ...sent)),
  }
  return { place, turn, asked }
}

test('a sync cut short at a store made again goes on from where it came to: each score is sent once, and the store is met anew once', async (t) => {
  const identity = await someoneAt(running)
  let address = running.address
  const { place, turn, asked } = placeInTurns(identity, () => address)
  const phone = device(identity, place)
  for (const title of ['Aria', 'Bourrée', 'Courante', 'Double', 'Écossaise']) {
    phone.save(score(title[0]?.toLowerCase() ?? '', title))
  }
  turn.left = 6
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })

  address = await anotherPlace(t, identity)
  asked.length = 0
  turn.left = 4
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(asked, [0, 0, 'a', 'b'])
  assert.deepEqual(phone.scores(), [
    'Aria @1',
    'Bourrée @1',
    'Courante @undefined',
    'Double @undefined',
    'Écossaise @undefined',
  ])

  // The score whose write the place never had is asked for and then sent,
  // after the others.
  asked.length = 0
  turn.left = 5
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 2 })
  assert.deepEqual(asked, [0, 'c', 'd', 'é', 'c'])
  const there = placeOf(address, identity)
  assert.equal(await held(identity, 'a', there), 'Aria @1')
  assert.equal(await held(identity, 'é', there), 'Écossaise @1')
})

test('a sync cut short goes on past the scores a place refused: each is asked for once, and one written since is sent again', async (t) => {
  const small = await startOnNode({ PLACE_SCORE_BYTES: '100' })
  t.after(() => small.stop())
  const identity = await someoneAt(small)
  const { place, turn, asked } = placeInTurns(identity, () => small.address)
  const phone = device(identity, place)
  for (const id of ['a', 'b', 'c', 'd']) phone.save(score(id, `Study ${id}`))
  turn.left = 3
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(asked, [0, 'a', 'b'])

  // The score whose write the place never had is asked for and then sent,
  // after the others.
  phone.save(score('b', 'Study b, edited'))
  asked.length = 0
  turn.left = 5
  assert.deepEqual(await phone.sync(), {
    ...QUIET,
    since: 0,
    refused: { id: 'a', why: TOO_LARGE },
  })
  assert.deepEqual(asked, [0, 'b', 'c', 'd', 'c'])
})

// A place that refuses every write, as whatever is given last to `refuse`, and
// counts them.
function refusingPlace(identity: Identity) {
  const sent: string[] = []
  let why: PlaceError | undefined
  const place = otherwise(identity, ({ write }) => ({
    async write(...written) {
      sent.push(written[0])
      if (why) throw why
      await write(...written)
    },
  }))
  return {
    place,
    sent,
    refuse(error: PlaceError | undefined) {
      why = error
    },
  }
}

test('no refusal makes a loop: whatever a place refuses a score with, it is sent once a minute, then less and less often, and at once when it was changed', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  for (const why of [
    new PlaceError('Failed', 500),
    new PlaceError('Never heard of it', 400),
    TOO_LARGE,
    new PlaceError('No room', 507),
  ]) {
    const identity = await someoneAt(running)
    const { place, sent, refuse } = refusingPlace(identity)
    const phone = device(identity, place)
    phone.save(score('a', 'Aria'))
    refuse(why)
    // Every second of an hour, as if something always asked for a sync.
    for (let second = 0; second < 3600; second += 10) {
      await phone.sync().catch(() => undefined)
      t.mock.timers.tick(10_000)
    }
    // After 0, 1, 3, 7, 15, and 31 minutes.
    assert.equal(sent.length, 6, why.message)
    const { refused } = await phone.sync()
    assert.equal(refused?.why, why)

    refuse(undefined)
    phone.save(score('a', 'Aria, edited'))
    t.mock.timers.tick(1000)
    await phone.sync()
    await phone.sync()
    assert.deepEqual(phone.scores(), ['Aria, edited @1'])
  }
})

test('a score that a place fails on holds up no other for longer than one sync', async () => {
  const identity = await someoneAt(running)
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(id, ...sent) {
        if (id === 'a') throw new PlaceError('Failed', 500)
        await write(id, ...sent)
      },
    })),
  )
  for (const id of ['a', 'b', 'c']) phone.save(score(id, `Study ${id}`))
  await assert.rejects(phone.sync(), PlaceError)
  const { refused, unsent } = await phone.sync()
  assert.equal(refused?.why.message, 'Failed')
  assert.equal(unsent, 0)
  assert.deepEqual(phone.scores(), [
    'Study a @undefined',
    'Study b @1',
    'Study c @1',
  ])
})

test('a score that a place can’t give is asked for again only after a wait, and the others come', async () => {
  const identity = await someoneAt(running)
  const desk = device(identity)
  for (const id of ['a', 'b']) desk.save(score(id, `Study ${id}`))
  await desk.sync()
  const read: string[] = []
  const phone = device(
    identity,
    otherwise(identity, (honest) => ({
      read(id) {
        read.push(id)
        if (id === 'a') throw new PlaceError('Failed', 500)
        return honest.read(id)
      },
    })),
  )
  await assert.rejects(phone.sync(), PlaceError)
  for (let time = 0; time < 5; time += 1) {
    const { refused, waiting } = await phone.sync(true)
    assert.equal(refused?.why.message, 'Failed')
    assert.equal(waiting, 1)
  }
  assert.deepEqual(read, ['a', 'b'])
  assert.deepEqual(phone.scores(), ['Study b @1'])
})

// A place that counts how often each score is read from it.
function countingPlace(identity: Identity) {
  const reads: string[] = []
  const place = otherwise(identity, (honest) => ({
    read(...asked) {
      reads.push(asked[0])
      return honest.read(...asked)
    },
  }))
  return { place, reads }
}

test('a score there is no room for on this device holds up no other, either way, is read once, and is stored once there is room', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const identity = await someoneAt(running)
  const desk = device(identity)
  const { place, reads } = countingPlace(identity)
  const phone = device(identity, place)
  desk.save(score('long', 'A long score'))
  desk.save(score('short', 'A short score'))
  await desk.sync()
  phone.tooLong.add('A long score')
  phone.save(score('own', 'Written on the phone'))

  const without = {
    ...QUIET,
    since: 0,
    waiting: 1,
    refused: { id: 'long', why: noRoomFor('A long score') },
  }
  for (let minute = 0; minute < 10; minute += 1) {
    assert.deepEqual(await phone.sync(), without)
    t.mock.timers.tick(60_000)
  }
  assert.deepEqual(phone.scores(), [
    'A short score @1',
    'Written on the phone @1',
  ])
  assert.equal(await held(identity, 'own'), 'Written on the phone @1')
  assert.deepEqual(reads, ['long', 'short'])

  phone.tooLong.clear()
  t.mock.timers.tick(60 * 60_000)
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 3 })
  assert.equal(phone.scoreOf('long')?.title, 'A long score')
  assert.deepEqual(reads, ['long', 'short'])
})

test('a change to a score, two edits of one, and two of a piece that there is no room for leave what is here, unsaid to be kept, and the others synced', async () => {
  const { phone, desk, identity } = await twoDevices()
  const piece = { id: 'piece', title: 'Study', composer: '', book: 'b' }
  desk.save(score('taken', 'Aria'))
  desk.save(score('apart', 'Bourrée'))
  desk.savePiece(piece)
  await desk.sync()
  await phone.sync()

  desk.save(score('taken', 'Aria in G'))
  desk.save(score('apart', 'Bourrée, at the desk'))
  desk.savePiece({ ...piece, title: 'Study in C' })
  desk.save(score('last', 'Courante'))
  await desk.sync()
  phone.save(score('apart', 'Bourrée, on the phone'))
  phone.savePiece({ ...piece, composer: 'Sor' })
  // The second score that the desk's version becomes, and what the two make of
  // the piece.
  const second = 'Bourrée, at the desk (from another device)'
  for (const title of ['Aria in G', second, 'Study in C']) {
    phone.tooLong.add(title)
  }
  const { waiting, refused } = await phone.sync()
  assert.equal(waiting, 3)
  assert.deepEqual(refused, { id: 'taken', why: noRoomFor('Aria in G') })
  assert.deepEqual(phone.scores(), [
    'Aria @1',
    'Bourrée, on the phone @1*',
    'Courante @1',
    'Study @1*',
  ])
  assert.equal(phone.isKept('taken'), false)
  assert.equal(phone.pieceOf('piece')?.composer, 'Sor')
  assert.equal(await held(identity, 'apart'), 'Bourrée, at the desk @2')

  // Another change of the desk's is another score to find room for.
  desk.save(score('taken', 'Aria'))
  await desk.sync()
  await phone.sync()
  assert.equal(phone.isKept('taken'), true)
})

test('a piece deleted and put back on two devices is one, with what each did to it', async () => {
  const { phone, desk } = await twoDevices()
  const piece = { id: 'p', title: 'Study', composer: '', book: 'b' }
  desk.savePiece(piece)
  await desk.sync()
  await phone.sync()
  desk.delete('p')
  await desk.sync()
  await phone.sync()
  desk.putBack('p')
  await desk.sync()

  phone.putBack('p')
  phone.savePiece({ ...piece, title: 'Study in C' })
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 3 })
  await desk.sync()
  assert.deepEqual(phone.scores(), ['Study in C @4'])
  assert.deepEqual(desk.scores(), ['Study in C @4'])
})

test('a piece is joined with no earlier version where the place gives out what is none, as a deletion that an older place kept', async () => {
  const identity = await someoneAt(running)
  const desk = device(identity)
  let word: Held | undefined
  const phone = device(
    identity,
    otherwise(identity, ({ read }) => ({
      read: async (id, rev) =>
        rev === undefined ? read(id) : word && { ...word, isDeleted: false },
    })),
  )
  const piece = { id: 'p', title: 'Study', composer: '', book: 'b' }
  desk.savePiece(piece)
  await desk.sync()
  desk.delete('p')
  await desk.sync()
  word = await placeOf(running.address, identity).read('p')
  assert.equal(word?.isDeleted, true)
  phone.savePiece(piece)
  await phone.sync()
  desk.putBack('p')
  desk.savePiece({ ...piece, composer: 'Sor' })
  await desk.sync()

  phone.savePiece({ ...piece, title: 'Study in C' })
  const { wrong } = await phone.sync()
  assert.deepEqual(wrong, [])
  assert.equal(phone.pieceOf('p')?.title, 'Study in C')
})

test('what can’t be opened here is read once, however often the place is asked, and again once it has changed', async () => {
  const identity = await someoneAt(running)
  for (const id of ['x', 'y']) {
    const newer = score(id, `Study ${id}`)
    await writeAsVersion(identity, newer, SCHEMA_VERSION + 1, undefined)
  }
  const honest = placeOf(running.address, identity)
  await honest.write('z', new Uint8Array(100), undefined, false)
  const { place, reads } = countingPlace(identity)
  const phone = device(identity, place)
  phone.save(score('a', 'Aria'))
  for (const isAsking of [false, true, true, false]) {
    const { newer, wrong } = await phone.sync(isAsking)
    assert.deepEqual([newer, wrong], [['x', 'y'], ['z']])
  }
  assert.deepEqual(reads, ['x', 'y', 'z'])
  // Deleting something makes room, which is no help to these.
  phone.delete('a')
  await phone.sync()
  assert.deepEqual(reads, ['x', 'y', 'z'])

  await writeAsVersion(identity, score('x', 'Study in C'), SCHEMA_VERSION, 1)
  assert.deepEqual((await phone.sync()).newer, ['y'])
  assert.deepEqual(reads, ['x', 'y', 'z', 'x'])
  assert.deepEqual(phone.scores(), ['Study in C @2'])
})

test('another device’s version whose second score is in the trash has it out again, and where that was changed, a second score of its own', async () => {
  for (const isChanged of [false, true]) {
    const { phone, desk } = await twoDevices()
    phone.save(score('a', 'Aria'))
    await phone.sync()
    await desk.sync()
    const editApart = async (ofPhone: string) => {
      desk.save(score('a', 'Aria in G'))
      phone.save(score('a', ofPhone))
      for (const one of [desk, phone]) await one.sync()
    }
    const second = 'Aria in G (from another device)'
    await editApart('Aria in D')
    const id = phone.idOf(second)
    if (isChanged) phone.save(score(id, 'Mine now'))
    phone.delete(id)
    await phone.sync()
    await desk.sync()

    await editApart('Aria in F')
    assert.deepEqual(phone.deleted(), isChanged ? ['Mine now'] : [])
    const rev = isChanged ? 1 : 3
    assert.deepEqual(phone.scores(), ['Aria in F @5', `${second} @${rev}`])
    await desk.sync()
    assert.deepEqual(desk.scores(), phone.scores())
  }
})

test('once the place has done all it may in a day, little is sent until midnight UTC, and then everything', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1, 20) })
  const identity = await someoneAt(running)
  const { place, sent, refuse } = refusingPlace(identity)
  const phone = device(identity, place)
  const why = new PlaceError('All of today', 503, 'dayOver')
  refuse(why)
  for (const id of ['a', 'b', 'c']) phone.save(score(id, `Study ${id}`))
  for (let minute = 20 * 60; minute < 24 * 60; minute += 1) {
    if (minute % 10 === 0) phone.save(score('d', `Written at ${minute}`))
    await phone.sync().catch((error: unknown) => assert.equal(error, why))
    t.mock.timers.tick(60_000)
  }
  // After 0, 1, 3, 7, 15, and 31 minutes, and then each hour.
  assert.equal(sent.length, 9)
  assert.equal(phone.scores().length, 4)

  refuse(undefined)
  const { refused, unsent } = await phone.sync()
  assert.equal(refused, undefined)
  assert.equal(unsent, 0)
  assert.deepEqual(phone.scores(), [
    'Study a @1',
    'Study b @1',
    'Study c @1',
    'Written at 1430 @1',
  ])
})

test('what there was no room for is sent once something was deleted', async () => {
  const identity = await someoneAt(running)
  const { place, refuse } = refusingPlace(identity)
  const phone = device(identity, place)
  phone.save(score('a', 'Aria'))
  await phone.sync()
  refuse(new PlaceError('No room', 507))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  refuse(undefined)
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Aria @1', 'Bourrée @undefined'])
  phone.delete('a')
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Bourrée @1'])
})

test('a score of pages that two devices changed while apart is one on both, and nothing is sent of it from then on', async () => {
  const { phone, desk } = await twoDevices()
  const piece = { id: 'p', title: 'Study', composer: '', book: 'b' }
  desk.savePiece(piece)
  await desk.sync()
  await phone.sync()
  const both = { ...piece, title: 'Study in C', composer: 'Sor' }
  desk.savePiece({ ...piece, composer: 'Sor' })
  phone.savePiece({ ...piece, title: 'Study in C' })
  for (const one of [desk, phone, desk]) await one.sync()
  assert.deepEqual(desk.pieceOf('p'), both)
  assert.deepEqual(phone.pieceOf('p'), both)
  assert.equal((await phone.sync()).since, 3)

  // What one of them has already is not sent once more by the other.
  desk.savePiece({ ...both, composer: 'Fernando Sor', title: 'Study' })
  phone.savePiece({ ...both, title: 'Study' })
  for (const one of [desk, phone, desk, phone]) await one.sync()
  assert.equal((await phone.sync()).since, 4)
})

test('a sync cut short goes on past the scores a newer Gakufu sealed, and comes to the others', async () => {
  const identity = await someoneAt(running)
  for (const id of ['x', 'y', 'z']) {
    const newer = score(id, `Study ${id}`)
    await writeAsVersion(identity, newer, SCHEMA_VERSION + 1, undefined)
  }
  const desk = device(identity)
  desk.save(score('a', 'Aria'))
  await desk.sync()

  const { place, turn, asked } = placeInTurns(identity, () => running.address)
  const phone = device(identity, place)
  turn.left = 3
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(asked, [0, 'x', 'y'])
  asked.length = 0
  turn.left = 3
  assert.deepEqual(await phone.sync(), {
    ...QUIET,
    since: 0,
    newer: ['x', 'y', 'z'],
  })
  assert.deepEqual(asked, [0, 'z', 'a'])
  assert.deepEqual(phone.scores(), ['Aria @1'])
})

test('a score written on another device each time it is sent is said to be still unsent', async () => {
  const identity = await someoneAt(running)
  const desk = device(identity)
  desk.save(score('a', 'Aria'))
  await desk.sync()
  let edits = 0
  // The desk writes the score each time just before the phone's write.
  const phone = device(
    identity,
    otherwise(identity, ({ write }) => ({
      async write(...sent) {
        edits += 1
        desk.save(score('a', `Aria, desk ${edits}`))
        await desk.sync()
        await write(...sent)
      },
    })),
  )
  await phone.sync()
  phone.save(score('a', 'Aria, phone'))
  assert.deepEqual(await phone.sync(), {
    ...QUIET,
    since: 1,
    copies: 2,
    unsent: 2,
  })
  assert.ok(phone.scores().includes('Aria, phone @3*'))
})

test('a new device passes over the deletions of scores it never had without asking, and a sync cut short while taking scores goes on after the last it took', async () => {
  const identity = await someoneAt(running)
  const desk = device(identity)
  for (const id of ['x', 'y', 'z']) desk.save(score(id, `Deleted ${id}`))
  await desk.sync()
  for (const id of ['x', 'y', 'z']) desk.delete(id)
  await desk.sync()
  for (const title of ['Aria', 'Bourrée', 'Courante']) {
    desk.save(score(title[0]?.toLowerCase() ?? '', title))
  }
  await desk.sync()

  const { place, turn, asked } = placeInTurns(identity, () => running.address)
  const phone = device(identity, place)
  turn.left = 3
  await assert.rejects(phone.sync(), PlaceError)
  assert.deepEqual(asked, [0, 'a', 'b'])
  assert.deepEqual(phone.scores(), ['Aria @1', 'Bourrée @1'])

  asked.length = 0
  turn.left = 2
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 9 })
  assert.deepEqual(asked, [8, 'c'])
  assert.deepEqual(phone.scores(), ['Aria @1', 'Bourrée @1', 'Courante @1'])
  assert.deepEqual(phone.deleted(), [])
})

test('a place that went back to an older state of the library takes no score back with it: what it has of one becomes a second score', async (t) => {
  const identity = await someoneAt(running)
  let address = running.address
  const phone = device(
    identity,
    placeAt(identity, () => address),
  )
  phone.save(score('a', 'Aria'))
  await phone.sync()
  phone.save(score('a', 'Aria in G'))
  await phone.sync()
  await phone.sync()

  // The same place as it was before the edit, with one change in all.
  address = await anotherPlace(t, identity)
  const before = device(identity, placeOf(address, identity))
  before.save(score('a', 'Aria'))
  await before.sync()
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 1, copies: 1 })
  assert.deepEqual(phone.scores(), [
    'Aria (from another device) @1',
    'Aria in G @2',
  ])
  assert.equal(
    await held(identity, 'a', placeOf(address, identity)),
    'Aria in G @2',
  )
})

test('a place that hands out another score, another key’s score, an earlier revision, a deletion nobody made, or nothing is found out for that score alone: none of it is taken, and the other scores are synced', async () => {
  const identity = await someoneAt(running)
  const phone = device(identity)
  phone.save(score('a', 'Aria'))
  phone.save(score('b', 'Bourrée'))
  await phone.sync()
  const honest = placeOf(running.address, identity)
  const first = await honest.read('a')
  assert.ok(first)
  phone.save(score('a', 'Aria in G'))
  phone.save(score('c', 'Courante'))
  await phone.sync()
  const stranger = await someoneAt(running)
  const theirs = device(stranger)
  theirs.save(score('a', 'A stranger’s'))
  await theirs.sync()
  const strangers = await placeOf(running.address, stranger).read('a')
  assert.ok(strangers)

  const lies: ((honest: Place) => Partial<Place>)[] = [
    // Another score's bytes under this one's name.
    ({ read }) => ({ read: (id) => read(id === 'a' ? 'b' : id) }),
    // What another key sealed, at the same revision.
    ({ read }) => ({
      read: async (id) => (id === 'a' ? { ...strangers, rev: 2 } : read(id)),
    }),
    // What the score held a revision ago, as its latest.
    ({ read }) => ({
      read: async (id) => (id === 'a' ? { ...first, rev: 2 } : read(id)),
    }),
    // A deletion, made of a score's bytes.
    ({ read }) => ({
      read: async (id) =>
        id === 'a' ? { ...first, rev: 2, isDeleted: true } : read(id),
    }),
    // A score that the place says it never had.
    ({ read }) => ({
      read: async (id) => (id === 'a' ? undefined : read(id)),
    }),
  ]
  for (const lie of lies) {
    const desk = device(identity, otherwise(identity, lie))
    const synced = await desk.sync()
    assert.deepEqual(synced.wrong, ['a'])
    assert.deepEqual(desk.scores(), ['Bourrée @1', 'Courante @1'])
    assert.deepEqual(desk.deleted(), [])
  }
})

test('a place that goes back to an earlier revision of a score is found out: the score stays as it is here, and an edit made after it is still to be sent', async () => {
  const identity = await someoneAt(running)
  let isLying = false
  const earlier = { id: 'a', rev: 1, seq: 9, deleted: false }
  const phone = device(
    identity,
    otherwise(identity, ({ changes }) => ({
      async changes(since) {
        const honest = await changes(since)
        return isLying ? { ...honest, changes: [earlier], seq: 9 } : honest
      },
    })),
  )
  phone.save(score('a', 'Aria'))
  await phone.sync()
  phone.save(score('a', 'Aria in G'))
  await phone.sync()
  assert.equal(await held(identity, 'a'), 'Aria in G @2')

  isLying = true
  assert.deepEqual((await phone.sync()).wrong, ['a'])
  assert.deepEqual(phone.scores(), ['Aria in G @2'])
  phone.save(score('a', 'Aria in A'))
  assert.deepEqual((await phone.sync()).wrong, ['a'])
  assert.deepEqual(phone.scores(), ['Aria in A @2*'])
})

// Writes a score to the place as a Gakufu whose files are of `version`
// seals it, in the place of revision `replaces`.
async function writeAsVersion(
  identity: Identity,
  saved: Score,
  version: number,
  replaces: number | undefined,
): Promise<void> {
  const file = JSON.parse(scoreToFile(saved))
  const versioned = {
    ...file,
    score: { ...file.score, schemaVersion: version },
  }
  const bound = {
    id: saved.id,
    rev: (replaces ?? 0) + 1,
    kind: 'score',
  } as const
  const body = await seal(
    identity.sealing,
    bound,
    `${Date.now()}\n${JSON.stringify(versioned)}`,
  )
  await placeOf(running.address, identity).write(
    saved.id,
    body,
    replaces,
    false,
  )
}

// A score whose first note has a syllable and a slur to the second. `held`
// is what the syllable itself says of being held, as each does since
// version 3 of a score's file: before, the slur alone said it.
function sung(held: { heldOver?: number }): Score {
  const slurred = structuredClone(score('a', 'Aria'))
  const [first, second] =
    slurred.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.ok(first && second)
  first.lyrics = [{ verse: 1, text: 'oh', ...held }]
  first.slurStart = true
  second.slurEnd = true
  return slurred
}

// A score with a mark of each kind that a score's file holds since its
// version 4.
function marked(): Score {
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    measure,
    voice: 0,
    event,
  })
  const pitch = { step: 'D', alter: 1, octave: 5 } as const
  const grace = { pitches: [pitch], slashed: true, slurred: true }
  let made = setGraceNotes(score('a', 'Aria'), at(0, 0), grace)
  made = setOrnament(made, [at(0, 1)], { kind: 'trill', alter: -1, line: true })
  made = setArpeggio(made, [at(0, 2)], 'down')
  made = setTremolo(made, [at(0, 3)], 3)
  made = setTremoloToNext(made, at(1, 0), 2)
  made = setGlissando(made, at(1, 2), 'wavy')
  made = setBreak(made, [at(1, 3)], 'caesura')
  made = toggleArticulation(made, [at(2, 0)], 'staccatissimo')
  made = setDynamic(made, at(2, 1), 'sfz')
  made = setWords(made, at(2, 2), 'dolce', 'below')
  return setMeasureMeta(made, 1, { rehearsal: 'A' })
}

test('a score with grace notes, ornaments, and words comes back from the place equal, and is neither sent again nor made a second score', async () => {
  const { phone, desk } = await twoDevices()
  phone.save(marked())
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(desk.scoreOf('a'), marked())

  // The same music brought to a third library is the same score.
  await desk.leave()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(desk.scores(), ['Aria @1'])
})

test('a score played in a sound of a soundfont comes back from the place with the sound’s name, and is neither sent again nor made a second score', async () => {
  const { phone, desk } = await twoDevices()
  const imported = setSound(score('a', 'Aria'), 0, {
    font: '4b2-9zk1f',
    fontName: 'Test tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
  })
  phone.save(imported)
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(desk.scoreOf('a'), imported)
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(phone.scores(), ['Aria @1'])
})

test('a score sealed before a score’s file had grace notes, a guitar’s bends, notes in parentheses, slashes, or ticks is taken as this Gakufu holds it, and is not sent again', async () => {
  for (const version of [3, 4, 5, 6, 7]) {
    const identity = await someoneAt(running)
    await writeAsVersion(identity, score('a', 'Aria'), version, undefined)
    const phone = device(identity)
    assert.deepEqual(await phone.sync(), { ...QUIET, since: 1 })
    assert.deepEqual(phone.scoreOf('a'), score('a', 'Aria'))
    assert.equal(phone.scoreOf('a')?.schemaVersion, 8)
    assert.deepEqual(phone.scores(), ['Aria @1'])
  }
})

test('a score an older Gakufu sealed is taken as this one holds it, and is not sent again nor made a second score', async () => {
  const identity = await someoneAt(running)
  await writeAsVersion(identity, sung({}), 2, undefined)
  const phone = device(identity)
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(phone.scores(), ['Aria @1'])
  assert.deepEqual(phone.scoreOf('a'), sung({ heldOver: 1 }))
  // The same music stored here by this Gakufu is the same score.
  const desk = device(identity)
  desk.save(sung({ heldOver: 1 }))
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(desk.scores(), ['Aria @1'])
  assert.equal(await held(identity, 'a'), 'Aria @1')
})

test('a score a newer Gakufu sealed is left as it is at the place and here, with an edit made here still to be sent', async () => {
  const identity = await someoneAt(running)
  const phone = device(identity)
  phone.save(score('a', 'Aria'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0 })
  const there = placeOf(running.address, identity)
  const newer = score('a', 'Aria, from a newer Gakufu')
  await writeAsVersion(identity, newer, SCHEMA_VERSION + 1, 1)
  phone.save(score('a', 'Aria, edited here'))
  assert.deepEqual(await phone.sync(), { ...QUIET, since: 0, newer: ['a'] })
  assert.deepEqual(phone.scores(), ['Aria, edited here @1*'])
  assert.equal((await there.read('a'))?.rev, 2)
})

function song(id: string, title: string): Song {
  const { song: read } = readSong('[Verse]\nG     Em\nPaper kites\n', id)
  return withFields(read, { title, artist: 'The Attic' })
}

test('a song made on one device is on the other as it was made, and an edit and a deletion follow it', async () => {
  const { phone, desk } = await twoDevices()
  phone.saveSong(song('a', 'Paper Kites'))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 1 })
  assert.deepEqual(desk.songOf('a'), song('a', 'Paper Kites'))

  desk.saveSong(song('a', 'Kites of Paper'))
  await desk.sync()
  await phone.sync()
  assert.deepEqual(phone.scores(), ['Kites of Paper @2'])
  phone.delete('a')
  await phone.sync()
  await desk.sync()
  assert.deepEqual(desk.deleted(), ['Kites of Paper'])
})

test('a song edited on two devices while apart becomes two songs on both, with neither edit lost', async () => {
  const { phone, desk } = await twoDevices()
  phone.saveSong(song('a', 'Paper Kites'))
  await phone.sync()
  await desk.sync()
  phone.saveSong(song('a', 'Kites, on the phone'))
  desk.saveSong(song('a', 'Kites, at the desk'))
  await phone.sync()
  assert.deepEqual(await desk.sync(), { ...QUIET, since: 2, copies: 1 })
  await phone.sync()
  const both = [
    'Kites, at the desk @3',
    'Kites, on the phone (from another device) @1',
  ]
  assert.deepEqual(desk.scores(), both)
  assert.deepEqual(phone.scores(), both)
  const second = phone.idOf('Kites, on the phone (from another device)')
  assert.equal(phone.songOf(second)?.artist, 'The Attic')
})

test('a song at the place is a score of a newer Gakufu to one from before songs synced, which leaves such a score as it is', async () => {
  const { identity, phone } = await twoDevices()
  phone.saveSong(song('a', 'Paper Kites'))
  await phone.sync()
  // It opens what is sealed as a score, whose reader this still is.
  await assert.rejects(held(identity, 'a'), NewerFileError)
})

test('a place whose list of changes does not go on is asked no further, and nothing is changed', async () => {
  const identity = await someoneAt(running)
  let asked = 0
  const same = Array.from({ length: 500 }, (_, index) => ({
    id: `score ${index}`,
    rev: 1,
    seq: index + 1,
    deleted: false,
  }))
  const phone = device(
    identity,
    otherwise(identity, () => ({
      async changes() {
        asked += 1
        return { changes: same, seq: 500, store: 'a store', known: true }
      },
    })),
  )
  phone.save(score('a', 'Aria'))
  await assert.rejects(phone.sync(), PlaceLies)
  assert.equal(asked, 2)
  assert.deepEqual(phone.scores(), ['Aria @undefined'])
})
