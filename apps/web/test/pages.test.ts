// What of a book goes to another device and in which files, and what is made of
// two devices' changes to its pages and to what is written on them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BookPage, Stroke } from '@gakufu/pages'
import {
  linesSent,
  linesToSend,
  linesTogether,
  putThere,
  takenAway,
  type Line,
} from '../src/book/lines.ts'
import {
  hasAsItCame,
  itemsIn,
  lacking,
  neededFor,
  nextPack,
  packWith,
  takesToSend,
  withCurrentPacks,
  type Need,
  type PackedBook,
} from '../src/book/packs.ts'
import { booksTogether, piecesTogether } from '../src/place/ofPages.ts'

const frame = { left: 0, top: 0, right: 100, bottom: 200 }

function page(number: number, how: Partial<BookPage> = {}): BookPage {
  return {
    number,
    width: 100,
    height: 200,
    frame,
    lines: [],
    cuts: [],
    ...how,
  }
}

const cleaned = (bytes: number): BookPage['cleaned'] => ({
  turn: 0,
  slant: 0,
  width: 100,
  height: 200,
  bend: [],
  bytes,
})

function book(pages: BookPage[], how: Partial<PackedBook> = {}): PackedBook {
  return {
    id: 'b',
    name: 'Book',
    from: 'pdf',
    original: 30_000_000,
    pages,
    ...how,
  }
}

const named = (needs: Need[]) =>
  needs.map(({ kind, number, version }) =>
    [kind, number, version].filter((part) => part !== undefined).join(' '),
  )

// Packs what is lacking of a book as it is sent, a file at a time.
async function sent(one: PackedBook, sizeOf = 400_000): Promise<PackedBook> {
  let now = one
  for (let at = 1; lacking(now).length > 0; at += 1) {
    const { file, holds } = await nextPack(now, lacking(now), async (need) => {
      return new Blob([new Uint8Array(sizeOf)], { type: `${need.kind}/x` })
    })
    const pack = { id: `f${at}`, bytes: file.size, holds }
    now = { ...now, packs: [...(now.packs ?? []), pack] }
  }
  return now
}

test('a scanned book sends its cleaned pages and not the scan, several in a file, each found by its place in one', async () => {
  const scanned = book(
    [1, 2, 3, 4, 5].map((number) =>
      page(number, { cleaned: cleaned(400_000) }),
    ),
  )
  assert.deepEqual(named(lacking(scanned)), [
    'cleaned 1',
    'cleaned 2',
    'cleaned 3',
    'cleaned 4',
    'cleaned 5',
  ])
  assert.equal(takesToSend(scanned), 2_000_000)
  const up = await sent(scanned)
  assert.deepEqual(
    up.packs?.map(({ holds }) => named(holds)),
    [
      ['cleaned 1', 'cleaned 2', 'cleaned 3'],
      ['cleaned 4', 'cleaned 5'],
    ],
  )
  assert.deepEqual(packWith(up, { kind: 'cleaned', number: 5 })?.item, {
    kind: 'cleaned',
    number: 5,
    type: 'cleaned/x',
    from: 400_000,
    to: 800_000,
  })
})

test('a page shown as it came goes as a picture where the PDF is larger, and as the whole PDF where that is smaller', async () => {
  const cover = page(1)
  const scanned = page(2, { cleaned: cleaned(400_000) })
  const large = book([cover, scanned])
  assert.deepEqual(named(lacking(large)), ['picture 1', 'cleaned 2'])
  assert.deepEqual(
    named(lacking(book([cover, scanned], { original: 200_000 }))),
    ['cleaned 2', 'pdf 0'],
  )
  const print = book([page(1), page(2)], { original: 2_000_000 })
  assert.deepEqual(named(lacking(print)), ['picture 1', 'picture 2'])
  // What was sent stays the choice, though the other would be smaller by now.
  const [first] = (await sent(large)).packs ?? []
  assert.ok(first)
  const smaller = { ...large, original: 200_000, packs: [first] }
  assert.deepEqual(named(lacking(smaller)), [])
})

test('photos go as they came where they are shown so, and a page that has both can be shown both ways elsewhere', async () => {
  const photos = book(
    [
      page(1, { cleaned: cleaned(300_000), asItWas: true }),
      page(2, { cleaned: cleaned(300_000) }),
    ],
    { from: 'photos', original: 8_000_000 },
  )
  assert.deepEqual(named(lacking(photos)), [
    'cleaned 1',
    'photo 1',
    'cleaned 2',
  ])
  assert.equal(takesToSend(photos), 4_600_000)
  const up = await sent(photos)
  assert.deepEqual(
    up.pages.map((one) => hasAsItCame(up, one)),
    [true, false],
  )
  const [, second] = up.pages
  assert.ok(second)
  assert.deepEqual(named(neededFor(up, [second])), ['cleaned 2'])
})

test('a page that was turned is sent again, alone, and is no longer found where it was', async () => {
  const pages = [1, 2].map((number) =>
    page(number, { cleaned: cleaned(400_000) }),
  )
  const up = await sent(book(pages))
  const turned = withCurrentPacks({
    ...up,
    pages: up.pages.with(
      0,
      page(1, { cleaned: cleaned(400_000), version: 'v' }),
    ),
  })
  assert.deepEqual(named(lacking(turned)), ['cleaned 1 v'])
  assert.deepEqual(named(itemsIn(turned)), ['cleaned 2'])
})

const stroke = (id: number, how: Partial<Stroke> = {}): Stroke => ({
  id,
  ink: 'red',
  width: 0.004,
  points: [0.1, 0.2, 0.15, 0.25, 0.1, 0.3],
  ...how,
})
const there = (id: number): Line => putThere(stroke(id), undefined)

const told = (lines: Line[]) =>
  lines.map((line) => ('stroke' in line ? line.stroke.id : `no ${line.erased}`))

test('two devices’ lines are all there, and one that was erased on either stays so, whichever is told first', () => {
  const ours = [there(1), there(2), takenAway(3, there(3))]
  const theirs = [takenAway(1, there(1)), there(3), there(4)]
  const both = ['no 1', 2, 'no 3', 4]
  assert.deepEqual(told(linesTogether(ours, theirs)), both)
  assert.deepEqual(told(linesTogether(theirs, ours)), both)
  assert.deepEqual(told(linesTogether([], ours)), told(ours))
})

test('a line that is put back after it was erased is there, over the erasing that another device still has', () => {
  const erased = takenAway(1, there(1))
  const back = putThere(stroke(1), erased)
  assert.deepEqual(told(linesTogether([erased], [back])), [1])
  assert.deepEqual(told(linesTogether([back], [erased])), [1])
  // Doing a thing twice is doing it once.
  assert.deepEqual(putThere(stroke(1), back), back)
  assert.deepEqual(takenAway(1, erased), erased)
})

test('a line from before lines were counted is one that is there', () => {
  const old: Line = { stroke: stroke(1) }
  assert.deepEqual(told(linesTogether([old], [takenAway(1, old)])), ['no 1'])
})

test('a line is sent as small whole numbers and comes back where it was, and the same is sent of what came', () => {
  const lines = [there(1.25), takenAway(2, there(2))]
  const numbers = linesToSend(lines)
  assert.deepEqual(numbers, [
    [1.25, 1, 1, 200, 5000, 10_000, 2500, 2500, -2500, 2500],
    [2, 2],
  ])
  assert.deepEqual(linesSent(numbers), lines)
  assert.deepEqual(linesToSend(linesSent(numbers)), numbers)
})

test('of a book that two devices changed, each page and each setting is the one that was changed, and of one that both did the later', () => {
  const base = book([page(1), page(2), page(3)])
  const ours = {
    ...base,
    name: 'Ours',
    pages: [page(1, { asItWas: true }), page(2, { version: 'ours' }), page(3)],
    packs: [{ id: 'a', bytes: 1, holds: [] }],
  }
  const theirs = {
    ...base,
    name: 'Theirs',
    pages: [page(1), page(2, { version: 'theirs' }), page(3, { version: 'c' })],
    packs: [{ id: 'b', bytes: 1, holds: [] }],
  }
  const versionsOf = (isOursLater: boolean) => {
    const both = booksTogether({ ours, theirs, base, isOursLater })
    return {
      name: both.name,
      pages: both.pages.map(({ asItWas, version }) => asItWas ?? version),
      packs: both.packs?.map(({ id }) => id),
    }
  }
  assert.deepEqual(versionsOf(true), {
    name: 'Ours',
    pages: [true, 'ours', 'c'],
    packs: ['b', 'a'],
  })
  assert.deepEqual(versionsOf(false), {
    name: 'Theirs',
    pages: [true, 'theirs', 'c'],
    packs: ['b', 'a'],
  })
})

test('a piece renamed on one device and cut otherwise on another is both', () => {
  const piece = { title: 'Piece', composer: '', book: 'b' }
  const parts = [{ page: 0, top: 0, bottom: 90 }]
  assert.deepEqual(
    piecesTogether({
      ours: { kind: 'piece', piece: { ...piece, title: 'Aria' }, pages: 3 },
      theirs: { kind: 'piece', piece: { ...piece, parts }, pages: 1 },
      base: { kind: 'piece', piece, pages: 3 },
      isOursLater: true,
    }),
    { kind: 'piece', piece: { ...piece, title: 'Aria', parts }, pages: 1 },
  )
})
