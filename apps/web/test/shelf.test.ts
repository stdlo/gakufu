// What the library shows: one list of scores, books, and lists in the order that
// was chosen, what is looked for in it, and what of it was deleted.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DeletedList } from '../src/deletedLists.ts'
import type { ScoreList } from '../src/lists.ts'
import type { OpenedTimes } from '../src/opened.ts'
import type { Settings } from '../src/settings.ts'
import {
  countHidden,
  idsOf,
  shelfOf,
  thingsIn,
  type Deleted,
  type Row,
} from '../src/shelf.ts'
import type { Listed } from '../src/stored.ts'

function score(id: string, title: string, updated: number): Listed {
  return { id, title, updated, instruments: ['piano'], measures: 8 }
}

const deletedAt = (listed: Listed, deleted: number): Listed => ({
  ...listed,
  deleted,
})

const MINUET = score('minuet', 'Minuet', 30)
const WALTZ = score('waltz', 'Waltz', 20)
const ETUDE = score('etude', 'Étude', 10)
const KITES: Listed = {
  id: 'kites',
  title: 'Paper Kites',
  updated: 25,
  instruments: [],
  measures: 0,
  song: { artist: 'The Attic' },
}

// A book of three pieces, with all of its pages besides.
const STUDIES: ScoreList = {
  id: 'studies',
  name: 'Studies',
  scores: ['no1', 'no2', 'no3'],
  book: { pieces: ['no1', 'no2', 'no3'], whole: 'all' },
}
const PIECES = [
  score('all', 'Studies', 5),
  score('no1', 'Studies, No. 1', 5),
  score('no2', 'Studies, No. 2', 5),
  score('no3', 'Studies, No. 3', 5),
]

const NOTHING = {
  lists: [],
  opened: {},
  openBooks: [],
  deletedLists: [],
  justDeleted: [],
}

function shelf(
  held: {
    scores: Listed[]
    lists?: ScoreList[]
    opened?: OpenedTimes
    openBooks?: string[]
    deletedLists?: DeletedList[]
    justDeleted?: string[]
  },
  order: Settings['libraryOrder'] = 'opened',
  search = '',
) {
  return shelfOf({ ...NOTHING, ...held }, order, search)
}

function nameOf(row: Row | Deleted): string {
  if (row.kind === 'score') return row.name
  return row.kind === 'deleted' ? row.title : row.list.name
}

const names = (rows: (Row | Deleted)[]) => rows.map(nameOf)

function onlyBook(rows: Row[]) {
  const [book] = rows.filter((row) => row.kind === 'book')
  assert.ok(book)
  return book
}

test('what was opened last is first, and until it is opened, what was changed last', () => {
  const opened = { etude: { opened: 25, added: 10 } }
  const { rows } = shelf({ scores: [MINUET, WALTZ, ETUDE], opened })
  assert.deepEqual(names(rows), ['Minuet', 'Étude', 'Waltz'])
  assert.deepEqual(
    rows.map(({ time }) => time),
    [30, 25, 20],
  )
})

test('what was added last is first, however often another was opened or changed since', () => {
  const waltz = { ...WALTZ, updated: 90 }
  const opened = { waltz: { opened: 95, added: 20 } }
  const { rows } = shelf({ scores: [waltz, ETUDE, MINUET], opened }, 'added')
  assert.deepEqual(names(rows), ['Minuet', 'Waltz', 'Étude'])
})

test('A to Z goes by numbers as numbers, with case and accents apart, and says no day', () => {
  const scores = ['No. 10', 'no. 2', 'Zebra', 'Étude', 'etudes', 'Easy'].map(
    (title, index) => score(`s${index}`, title, index),
  )
  const { rows } = shelf({ scores }, 'name')
  assert.deepEqual(names(rows), [
    'Easy',
    'Étude',
    'etudes',
    'no. 2',
    'No. 10',
    'Zebra',
  ])
  assert.ok(rows.every(({ time }) => time === undefined))
})

test('a book is one row, as recent as the latest of its pieces, which stand under it alone', () => {
  const opened = { no2: { opened: 25, added: 5 } }
  const { rows } = shelf({
    scores: [MINUET, WALTZ, ...PIECES],
    lists: [STUDIES],
    opened,
  })
  assert.deepEqual(names(rows), ['Minuet', 'Studies', 'Waltz'])
  const book = onlyBook(rows)
  assert.equal(book.count, 3)
  assert.equal(book.last?.name, 'No. 2')
  assert.equal(book.time, 25)
  assert.deepEqual(names(book.rows), ['All pages', 'No. 1', 'No. 2', 'No. 3'])
})

test('a book none of whose pieces was opened has none to go on at', () => {
  const { rows } = shelf({ scores: PIECES, lists: [STUDIES] })
  assert.equal(onlyBook(rows).last, undefined)
})

test('a book with one piece is that score', () => {
  const list = { ...STUDIES, scores: ['no1'], book: { pieces: ['no1'] } }
  const { rows } = shelf({
    scores: [score('no1', 'Studies, No. 1', 5)],
    lists: [list],
  })
  assert.deepEqual(names(rows), ['Studies, No. 1'])
})

test('a score that was put in a book is in it and in the library too, and a piece taken out is in the library', () => {
  const list = { ...STUDIES, scores: ['no3', 'minuet', 'no1'] }
  const { rows } = shelf({ scores: [MINUET, ...PIECES], lists: [list] })
  assert.deepEqual(names(rows), ['Minuet', 'Studies', 'Studies, No. 2'])
  assert.deepEqual(names(onlyBook(rows).rows), [
    'All pages',
    'No. 3',
    'Minuet',
    'No. 1',
  ])
})

test('a list of a person’s own is a row, and its scores stay rows', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: ['waltz', 'gone'] }
  const { rows } = shelf({ scores: [MINUET, WALTZ], lists: [lesson] })
  assert.deepEqual(names(rows), ['Minuet', 'Lesson', 'Waltz'])
  const [list] = rows.filter((row) => row.kind === 'list')
  assert.deepEqual(list?.scores, [WALTZ])
})

test('a list with nothing in it, which was just made, is first', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: [] }
  const { rows } = shelf({ scores: [MINUET], lists: [lesson] })
  assert.deepEqual(names(rows), ['Lesson', 'Minuet'])
})

test('a piece of a closed book is found by the book’s name and its own', () => {
  const held = { scores: [MINUET, ...PIECES], lists: [STUDIES] }
  const { rows } = shelf(held, 'opened', 'studies 2')
  assert.deepEqual(names(rows), ['No. 2'])
  const [found] = rows
  assert.ok(found?.kind === 'score')
  assert.equal(found.book?.name, 'Studies')
})

test('a book is found by its name, and its pieces are left in it', () => {
  const held = { scores: [MINUET, ...PIECES], lists: [STUDIES] }
  assert.deepEqual(names(shelf(held, 'opened', 'STUD').rows), ['Studies'])
})

test('a search needs every word, with case and accents apart', () => {
  const scores = [MINUET, ETUDE, score('etude2', 'Étude in C', 5)]
  assert.deepEqual(names(shelf({ scores }, 'opened', 'etude').rows), [
    'Étude',
    'Étude in C',
  ])
  assert.deepEqual(names(shelf({ scores }, 'opened', ' c  étude ').rows), [
    'Étude in C',
  ])
  assert.deepEqual(names(shelf({ scores }, 'opened', 'étude waltz').rows), [])
})

test('a song is a row among the scores, and is found by its name and its artist together', () => {
  const scores = [MINUET, KITES, WALTZ]
  const found = (search: string) =>
    names(shelf({ scores }, 'opened', search).rows)
  assert.deepEqual(found(''), ['Minuet', 'Paper Kites', 'Waltz'])
  assert.deepEqual(found('attic kites'), ['Paper Kites'])
  assert.deepEqual(found('cellar'), [])
})

test('a song deleted just now keeps its row in what its artist was looked for by', () => {
  const { rows } = shelf(
    { scores: [MINUET, deletedAt(KITES, 50)], justDeleted: ['kites'] },
    'opened',
    'attic',
  )
  assert.deepEqual(
    rows.map((row) => [row.kind, nameOf(row)]),
    [['deleted', 'Paper Kites']],
  )
})

test('a book that was deleted is one thing in the trash, and has a row where it was only while it was just deleted', () => {
  const gone = PIECES.map((one) => deletedAt(one, 50))
  const held = { scores: [MINUET, ...gone], lists: [STUDIES] }
  const justDeleted = gone.map(({ id }) => id)
  const now = shelf({ ...held, justDeleted })
  assert.deepEqual(names(now.rows), ['Minuet', 'Studies'])
  const later = shelf(held)
  assert.deepEqual(names(later.rows), ['Minuet'])
  for (const { trash } of [now, later]) {
    const [deleted, ...others] = trash
    assert.equal(deleted?.title, 'Studies')
    assert.equal(deleted?.pieces, 3)
    assert.equal(deleted?.scores.length, 4)
    assert.deepEqual(others, [])
  }
})

test('a piece deleted before its book is a thing of its own in the trash', () => {
  const [all, one, two, three] = PIECES
  assert.ok(all && one && two && three)
  const scores = [
    deletedAt(one, 40),
    ...[all, two, three].map((listed) => deletedAt(listed, 50)),
  ]
  const { trash } = shelf({ scores, lists: [STUDIES] })
  assert.deepEqual(names(trash), ['Studies', 'Studies, No. 1'])
})

test('a piece deleted just now keeps its place in its book', () => {
  const [all, one, two, three] = PIECES
  assert.ok(all && one && two && three)
  const { rows } = shelf({
    scores: [all, one, deletedAt(two, 50), three],
    lists: [STUDIES],
    justDeleted: ['no2'],
  })
  const book = onlyBook(rows)
  assert.equal(book.count, 2)
  assert.deepEqual(
    book.rows.map(({ kind }) => kind),
    ['score', 'score', 'deleted', 'score'],
  )
})

test('what a person put in a book stays a list once the book’s own pieces are gone', () => {
  const list = { ...STUDIES, scores: ['no1', 'minuet', 'no2', 'no3'] }
  const gone = PIECES.map((one) => deletedAt(one, 50))
  const { rows } = shelf({ scores: [MINUET, ...gone], lists: [list] })
  assert.deepEqual(
    rows.map((row) => [row.kind, nameOf(row)]),
    [
      ['score', 'Minuet'],
      ['list', 'Studies'],
    ],
  )
})

test('a book with one piece has a row as a list where a piece was taken out, or a person named it', () => {
  const kinds = (list: ScoreList) =>
    shelf({ scores: PIECES, lists: [list] })
      .rows.filter(({ kind }) => kind !== 'score')
      .map((row) => [row.kind, nameOf(row)])
  const one = { ...STUDIES, scores: ['no1'] }
  assert.deepEqual(kinds(one), [['list', 'Studies']])
  const named: ScoreList = {
    ...one,
    name: 'Lesson',
    book: { pieces: ['no1'], isNamed: true },
  }
  assert.deepEqual(kinds(named), [['list', 'Lesson']])
  assert.deepEqual(kinds({ ...one, book: { pieces: ['no1'] } }), [])
})

test('a book that was deleted whole has no other row, though a piece was taken out of it before', () => {
  const [all, one, two, three] = PIECES
  assert.ok(all && one && two && three)
  const { rows, trash } = shelf({
    scores: [one, ...[all, two, three].map((listed) => deletedAt(listed, 50))],
    lists: [{ ...STUDIES, scores: ['no2', 'no3'] }],
  })
  assert.deepEqual(names(rows), ['Studies, No. 1'])
  assert.deepEqual(names(trash), ['Studies'])
})

test('a piece deleted just now has a row of its own where its book is closed or not found', () => {
  const [all, one, two, three] = PIECES
  assert.ok(all && one && two && three)
  const held = {
    scores: [all, one, deletedAt(two, 50), three],
    lists: [{ ...STUDIES, name: 'Lesson' }],
    justDeleted: ['no2'],
  }
  const deletedIn = (openBooks: string[], search: string) =>
    names(
      shelf({ ...held, openBooks }, 'opened', search).rows.filter(
        ({ kind }) => kind === 'deleted',
      ),
    )
  assert.deepEqual(deletedIn([], ''), ['Studies, No. 2'])
  assert.deepEqual(deletedIn([], 'lesson 2'), ['Studies, No. 2'])
  assert.deepEqual(deletedIn(['studies'], 'lesson 2'), ['Studies, No. 2'])
  assert.deepEqual(deletedIn(['studies'], ''), [])
})

test('the pieces of a book that has another name than their titles say are called by their numbers', () => {
  const list = {
    ...STUDIES,
    name: 'Lesson',
    book: { pieces: ['no1', 'no2', 'no3'], titled: 'Studies' },
  }
  const { rows } = shelf({ scores: PIECES, lists: [list] })
  assert.deepEqual(names(onlyBook(rows).rows), ['No. 1', 'No. 2', 'No. 3'])
})

test('a deleted list is in the trash among the scores, what went last first, and has a row where it was while it was just deleted', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: ['waltz'] }
  const held = {
    scores: [MINUET, WALTZ, deletedAt(ETUDE, 50), deletedAt(KITES, 70)],
    deletedLists: [{ list: lesson, deleted: 60 }],
  }
  const { rows, trash } = shelf(held)
  assert.deepEqual(names(trash), ['Paper Kites', 'Lesson', 'Étude'])
  assert.deepEqual(names(rows), ['Minuet', 'Waltz'])
  const now = shelf({ ...held, justDeleted: ['lesson'] })
  assert.deepEqual(names(now.rows), ['Minuet', 'Lesson', 'Waltz'])
})

test('what is chosen is deleted as a book where all of it is chosen, else score by score, and nothing that is there no longer', () => {
  const lesson = { id: 'lesson', name: 'Lesson', scores: ['waltz'] }
  const held = {
    ...NOTHING,
    scores: [MINUET, WALTZ, deletedAt(ETUDE, 50), ...PIECES],
    lists: [STUDIES, lesson],
  }
  const book = ['all', 'no1', 'no2', 'no3']
  assert.deepEqual(
    thingsIn(new Set(['minuet', 'etude', 'lesson', ...book]), held),
    { scores: [book, ['minuet']], lists: ['lesson'] },
  )
  assert.deepEqual(thingsIn(new Set(['no3', 'no1']), held), {
    scores: [['no3'], ['no1']],
    lists: [],
  })
})

test('what is chosen is hidden where no row stands for all of it: what a search leaves out, and a book of which it shows one piece', () => {
  const held = { scores: [MINUET, WALTZ, ...PIECES], lists: [STUDIES] }
  const things = thingsIn(
    new Set(['minuet', 'waltz', 'all', 'no1', 'no2', 'no3']),
    { ...NOTHING, ...held },
  )
  const hiddenBy = (search: string) =>
    countHidden(things, shelf(held, 'name', search).rows)
  assert.equal(hiddenBy(''), 0)
  assert.equal(hiddenBy('minuet'), 2)
  assert.equal(hiddenBy('studies'), 2)
  assert.equal(hiddenBy('studies 3'), 3)
})

test('a list that is only taken for a book is deleted alone, and its scores stay', () => {
  const guessed: ScoreList = {
    ...STUDIES,
    book: { pieces: ['no1', 'no2', 'no3'], isGuessed: true },
  }
  const held = { ...NOTHING, scores: PIECES, lists: [guessed] }
  const book = onlyBook(shelf(held).rows)
  assert.deepEqual(idsOf(book), ['studies'])
  assert.deepEqual(thingsIn(new Set(idsOf(book)), held), {
    scores: [],
    lists: ['studies'],
  })
})
