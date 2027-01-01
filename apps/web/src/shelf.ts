// What the library shows, worked out from what it holds: one list in which each
// score, book, and list is a row, in the order that was chosen. Nothing here
// touches the browser's storage.

import type { DeletedList } from './deletedLists.ts'
import { nameIn, scoresOf, titledAs, type ScoreList } from './lists.ts'
import type { OpenedTimes } from './opened.ts'
import type { Settings } from './settings.ts'
import type { Listed } from './stored.ts'

export type ScoreShown = {
  kind: 'score'
  listed: Listed
  // What its row calls it: its title, or in a book what it is called there.
  name: string
  // The book it is in.
  book?: ScoreList
}

// A thing that was deleted, which is put back or deleted for good as one: a
// book's scores that went at one time, one score alone, or a list.
export type Deleted = {
  kind: 'deleted'
  // The id of one of its scores, or the list's.
  id: string
  title: string
  // When it was deleted.
  deleted: number
  // None for a list, whose scores stayed.
  scores: Listed[]
  list?: ScoreList
  // How many pieces of a book they are, where they are several.
  pieces?: number
  // What the book they are of is called.
  book?: string
}

export type BookShown = {
  kind: 'book'
  list: ScoreList
  isOpen: boolean
  // What stands under it, in its order.
  rows: (ScoreShown | Deleted)[]
  // How many pieces it has.
  count: number
  // Its own scores, which are deleted with it.
  own: Listed[]
  // The one that was opened last, if any was.
  last?: ScoreShown
}

export type ListShown = {
  kind: 'list'
  list: ScoreList
  // What is in it, in its order. It opens at the first.
  scores: Listed[]
}

export type Row = (ScoreShown | Deleted | BookShown | ListShown) & {
  // When it was last opened, or added, as the order goes by one of these.
  time?: number
}

type Held = {
  scores: Listed[]
  lists: ScoreList[]
  opened: OpenedTimes
  // The ids of the books that are open.
  openBooks: string[]
  deletedLists: DeletedList[]
  // The ids of what was deleted just now, which has a row where it was.
  justDeleted: string[]
}

// Case and accents apart, as a name is looked for.
function plain(text: string): string {
  return text.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()
}

// Whether a text has every word that is looked for.
function finder(search: string): (text: string) => boolean {
  const words = plain(search).split(/\s+/).filter(Boolean)
  return (text) => {
    const within = plain(text)
    return words.every((word) => within.includes(word))
  }
}

// What a row is found by: its name, and for a song its artist too, whom its row
// names.
function soughtOf(name: string, scores: Listed[]): string {
  return [name, ...scores.map(({ song }) => song?.artist ?? '')].join(' ')
}

// Puts names in order as a person does, in the browser's own language: No. 2
// before No. 10, and case and accents apart.
const inOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
}).compare

const isThere = ({ deleted }: Listed) => deleted === undefined

function scoreIn(list: ScoreList, listed: Listed): ScoreShown {
  const isWhole = listed.id === list.book?.whole
  const name = isWhole ? 'All pages' : nameIn(titledAs(list), listed.title)
  return { kind: 'score', listed, name, book: list }
}

function deletedAlone(listed: Listed): Deleted {
  const { id, title, deleted = 0 } = listed
  return { kind: 'deleted', id, title, deleted, scores: [listed] }
}

function deletedList({ list, deleted }: DeletedList): Deleted {
  const { id, name: title } = list
  return { kind: 'deleted', id, title, deleted, scores: [], list }
}

// A book as one row, or nothing for one with a single piece left: that stands
// in the library as any score does.
function bookShown(list: ScoreList, held: Held): BookShown | undefined {
  const { scores, opened, openBooks, justDeleted } = held
  const { pieces = [], whole = '' } = list.book ?? {}
  const shown = [whole, ...list.scores]
    .map((id) => scores.find((listed) => listed.id === id))
    .filter((listed) => listed !== undefined)
    .filter((listed) => isThere(listed) || justDeleted.includes(listed.id))
  const ofBook = shown.filter(({ id }) => pieces.includes(id))
  if (ofBook.length < 2 || !ofBook.some(isThere)) return undefined
  const there = shown.filter(isThere)
  const openedAt = ({ id }: Listed) => opened[id]?.opened ?? 0
  const last = there.reduce((one, other) =>
    openedAt(other) > openedAt(one) ? other : one,
  )
  return {
    kind: 'book',
    list,
    isOpen: openBooks.includes(list.id),
    rows: shown.map((listed) =>
      isThere(listed) ? scoreIn(list, listed) : deletedAlone(listed),
    ),
    count: there.filter(({ id }) => id !== whole).length,
    own: there.filter(({ id }) => id === whole || pieces.includes(id)),
    ...(openedAt(last) > 0 && { last: scoreIn(list, last) }),
  }
}

// Whether a list has a row as any list of a person's own does. One that is a
// book has it where its few pieces make it no row of a book, and something would
// else be lost: the name a person gave it, what they put in it, or the way to put
// back a piece they took out. It has none once all that was in it is deleted.
function isShownAsList(list: ScoreList, inList: Listed[]): boolean {
  const { scores, book } = list
  if (!book) return true
  if (scores.length > 0 && inList.length === 0) return false
  return (
    book.isNamed === true ||
    book.pieces.some((id) => !scores.includes(id)) ||
    inList.some(({ id }) => !book.pieces.includes(id))
  )
}

// What was deleted, with the scores of one book that went at one time together,
// and what went last first.
function deletedOf({ scores, lists, deletedLists }: Held): Deleted[] {
  const together = new Map<string, Listed[]>()
  const bookOf = (id: string) =>
    lists.find(({ book }) => book?.whole === id || book?.pieces.includes(id))
  for (const listed of scores) {
    if (isThere(listed)) continue
    const key = `${bookOf(listed.id)?.id ?? listed.id} ${listed.deleted}`
    together.set(key, [...(together.get(key) ?? []), listed])
  }
  const ofScores = [...together.values()].flatMap((some) => {
    const [first] = some
    const list = first && bookOf(first.id)
    if (!list) return some.map(deletedAlone)
    const book = list.name
    if (some.length === 1) return [{ ...deletedAlone(first), book }]
    const pieces = some.filter(({ id }) => id !== list.book?.whole).length
    return [{ ...deletedAlone(first), title: book, scores: some, pieces, book }]
  })
  return [...ofScores, ...deletedLists.map(deletedList)].toSorted(
    (one, other) => other.deleted - one.deleted,
  )
}

// The ids that choosing a row chooses. A list that is only taken for a book is
// deleted as a list is, and its scores stay.
export function idsOf(row: Row): string[] {
  switch (row.kind) {
    case 'score':
      return [row.listed.id]
    case 'book':
      return row.list.book?.isGuessed
        ? [row.list.id]
        : row.own.map(({ id }) => id)
    case 'list':
      return [row.list.id]
    case 'deleted':
      return []
  }
}

// What is deleted at one time: the things that scores are, each by the ids that
// are deleted together, and the ids of the lists.
export type Things = { scores: string[][]; lists: string[] }

// The things that chosen ids are, each: a book all of whose own scores are chosen
// is one, and so is each other score.
export function thingsIn(chosen: ReadonlySet<string>, held: Held): Things {
  const { scores, lists } = held
  const there = new Set(scores.filter(isThere).map(({ id }) => id))
  const alone = new Set([...chosen].filter((id) => there.has(id)))
  const books: string[][] = []
  for (const list of lists) {
    const book = bookShown(list, held)
    if (!book || list.book?.isGuessed) continue
    const own = book.own.map(({ id }) => id)
    if (!own.every((id) => alone.has(id))) continue
    books.push(own)
    for (const id of own) alone.delete(id)
  }
  return {
    scores: [...books, ...[...alone].map((id) => [id])],
    lists: lists.map(({ id }) => id).filter((id) => chosen.has(id)),
  }
}

// The ids that can be chosen in some rows, those in an open book with them.
export function idsIn(rows: Row[]): string[] {
  const ids = rows.flatMap((row) => [
    ...idsOf(row),
    ...(row.kind === 'book' && row.isOpen ? row.rows.flatMap(idsOf) : []),
  ])
  return [...new Set(ids)]
}

// How many of some things have no row among those shown, as where a search leaves
// out what was chosen before it. A book is one of them where not all of it that
// would go is in sight.
export function countHidden({ scores, lists }: Things, rows: Row[]): number {
  const shown = new Set(idsIn(rows))
  return [...scores, ...lists.map((id) => [id])].filter(
    (ids) => !ids.every((id) => shown.has(id)),
  ).length
}

// The pieces of a book that are looked for: by the book's name and their own
// together, or where the book's name alone has every word, which finds the book,
// by their own. One in a book that is found and open stands there already.
function foundIn(
  { list, isOpen, rows, own }: BookShown,
  has: (text: string) => boolean,
): ScoreShown[] {
  const isBookFound = has(list.name)
  if (isBookFound && isOpen) return []
  return rows
    .filter((row) => row.kind === 'score')
    .filter(({ listed, name }) => {
      if (!own.includes(listed)) return false
      return isBookFound
        ? listed.id !== list.book?.whole && has(name)
        : has(`${list.name} ${listed.title}`)
    })
}

export function shelfOf(
  held: Held,
  order: Settings['libraryOrder'],
  search: string,
): { rows: Row[]; trash: Deleted[] } {
  const { scores, lists, opened, justDeleted } = held
  const has = finder(search)

  // Until a score is opened on this device, when it was last changed stands for
  // when it was opened and when it was added.
  function timeOf({ id, updated }: Listed): number {
    const times = opened[id]
    if (!times) return updated
    return order === 'added' ? times.added : times.opened
  }

  const rows: { row: Row; name: string; time: number }[] = []
  // A book and a list are as recent as the latest of what is in them. A list
  // with nothing in it was just made.
  function add(row: Row, name: string, of: Listed[]) {
    const time = of.length > 0 ? Math.max(...of.map(timeOf)) : Infinity
    const isDated = order !== 'name' && of.length > 0
    rows.push({ row: isDated ? { ...row, time } : row, name, time })
  }

  const inBooks = new Set<string>()
  for (const list of lists) {
    const { name } = list
    const book = bookShown(list, held)
    if (!book) {
      const inList = scoresOf(list, scores)
      if (isShownAsList(list, inList) && has(name)) {
        add({ kind: 'list', list, scores: inList }, name, inList)
      }
      continue
    }
    for (const { id } of book.own) inBooks.add(id)
    if (has(name)) {
      add(book, name, book.own)
      // What was deleted has its row in the book only where that is in sight.
      const deleted = book.rows.filter((row) => row.kind === 'deleted')
      if (book.isOpen) for (const { id } of deleted) inBooks.add(id)
    }
    if (!search.trim()) continue
    for (const found of foundIn(book, has)) {
      add(found, found.listed.title, [found.listed])
    }
  }
  for (const listed of scores) {
    const { id, title } = listed
    if (!isThere(listed) || inBooks.has(id)) continue
    if (!has(soughtOf(title, [listed]))) continue
    add({ kind: 'score', listed, name: title }, title, [listed])
  }
  const trash = deletedOf(held)
  for (const row of trash) {
    const { id, title, list, book = '' } = row
    if (!justDeleted.includes(id) || inBooks.has(id)) continue
    if (!has(`${book} ${soughtOf(title, row.scores)}`)) continue
    add(row, title, list ? scoresOf(list, scores) : row.scores)
  }

  rows.sort((one, other) => {
    const byTime = order === 'name' ? 0 : other.time - one.time
    return byTime || inOrder(one.name, other.name)
  })
  return { rows: rows.map(({ row }) => row), trash }
}
