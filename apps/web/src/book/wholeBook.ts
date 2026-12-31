// Changes a whole book of the library at once: what it is called, a second one
// of it, or that it is one.

import { textThatFits } from '@gakufu/core'
import {
  BOOKS,
  changeList,
  deleteScores,
  LISTS,
  newId,
  PIECE,
  putRecord,
  tellOfChange,
  type StoredBook,
} from '../db.ts'
import { retitled, titledAs, type ScoreList } from '../lists.ts'
import {
  storedNew,
  storedPiece,
  type Listed,
  type Stored,
  type StoredPiece,
} from '../stored.ts'
import { change } from './changeBooks.ts'
import { BOOK_AND_BESIDE, putBook } from './putBook.ts'
import {
  booksToGather,
  booksToGatherAgain,
  type ToGather,
} from './gathering.ts'

// What the library stores of a score of a book, which is of notes or of pages.
type InBook = Stored | StoredPiece

// A record of a score of a book once what the book is called is changed in its
// titles, deleted where it was. One with nothing to change is as it was.
function withTitles(
  record: InBook,
  renamed: (title: string) => string,
): InBook {
  const title = renamed(record.title)
  const { deleted } = record
  const asDeleted = deleted === undefined ? {} : { deleted }
  if ('piece' in record) {
    const { cut } = record.piece
    const cutAs = cut && { cut: { ...cut, title: renamed(cut.title) } }
    const piece = { ...record.piece, title, ...cutAs }
    return { ...storedPiece(piece, record.pages), ...asDeleted }
  }
  if (title === record.title) return record
  return { ...storedNew({ ...record.score, title }), ...asDeleted }
}

// Reads each of a book's own scores, one after another, since each may have the
// pictures of its pages beside it, and then calls `then`.
function readOwn(
  transaction: IDBTransaction,
  { pieces, whole }: NonNullable<ScoreList['book']>,
  hear: (record: InBook) => void,
  then: () => void = () => undefined,
): void {
  const ids = whole === undefined ? pieces : [whole, ...pieces]
  const readFrom = (index: number) => {
    const id = ids[index]
    if (id === undefined) return then()
    const ofPages: IDBRequest<StoredPiece | undefined> = transaction
      .objectStore('pieces')
      .get(id)
    const ofNotes: IDBRequest<Stored | undefined> = transaction
      .objectStore('scores')
      .get(id)
    ofNotes.onsuccess = () => {
      const record = ofPages.result ?? ofNotes.result
      if (record) hear(record)
      readFrom(index + 1)
    }
  }
  readFrom(0)
}

// Calls a book something else, with every score in it that has the book's name
// in its own, those included that are deleted and can be put back.
export async function renameBook(id: string, name: string): Promise<void> {
  const stores = [...PIECE, 'scores', ...BOOK_AND_BESIDE, LISTS]
  await change(stores, (transaction) => {
    const lists = transaction.objectStore(LISTS)
    const ofPages: IDBRequest<StoredBook | undefined> = transaction
      .objectStore(BOOKS)
      .get(id)
    const kept: IDBRequest<ScoreList | undefined> = lists.get(id)
    kept.onsuccess = () => {
      const list = kept.result
      if (!list?.book) return
      const titled = titledAs(list)
      const renamed = (title: string) =>
        textThatFits('title', retitled(title, titled, name))
      const { titled: _, ...book } = list.book
      const called: ScoreList = {
        ...list,
        name,
        book: { ...book, isNamed: true },
      }
      lists.put(called)
      const pages = ofPages.result
      if (pages) {
        const { cutting } = pages
        putBook(transaction, {
          ...pages,
          name: renamed(pages.name),
          ...(cutting && {
            cutting: { ...cutting, name: renamed(cutting.name) },
          }),
        })
      }
      readOwn(transaction, list.book, (record) => {
        putRecord(transaction, withTitles(record, renamed))
      })
    }
  })
  tellOfChange()
}

// A second book: its id, and the ids of its own scores.
export type SecondBook = { list: string; copies: string[] }

// Stores a second book with a copy of each of a book's own scores. It is of the
// same pages, which are not stored again, and none of its scores is a cut of the
// first. All of it is written in one step, so a book there is no room for leaves
// nothing behind.
export async function duplicateBook(id: string): Promise<SecondBook> {
  const list = newId()
  const copies = new Map<string, string>()
  const besides = ['sources', 'reports']
  await change([...PIECE, 'scores', ...besides, LISTS], (transaction) => {
    const lists = transaction.objectStore(LISTS)
    const kept: IDBRequest<ScoreList | undefined> = lists.get(id)
    kept.onsuccess = () => {
      const first = kept.result
      if (!first?.book) return
      const { name, scores, book } = first
      const titled = titledAs(first)
      const copyName = textThatFits('title', `Copy of ${name}`)

      function copy(record: InBook) {
        if (record.deleted !== undefined) return
        const id = newId()
        copies.set(record.id, id)
        const title = textThatFits(
          'title',
          retitled(record.title, titled, copyName),
        )
        if ('piece' in record) {
          const { cut: _, ...piece } = record.piece
          const copied = storedPiece({ ...piece, id, title }, record.pages)
          putRecord(transaction, copied)
          return
        }
        putRecord(transaction, storedNew({ ...record.score, id, title }))
        for (const store of besides.map((one) =>
          transaction.objectStore(one),
        )) {
          const read: IDBRequest<{ id: string } | undefined> = store.get(
            record.id,
          )
          read.onsuccess = () => {
            if (read.result) store.put({ ...read.result, id })
          }
        }
      }

      readOwn(transaction, book, copy, () => {
        const pieces = book.pieces.flatMap((one) => copies.get(one) ?? [])
        const whole = copies.get(book.whole ?? '')
        const isOwn = new Set(book.pieces)
        const second: ScoreList = {
          id: list,
          name: copyName,
          scores: scores.flatMap(
            (one) => copies.get(one) ?? (isOwn.has(one) ? [] : one),
          ),
          book: { pieces, ...(whole !== undefined && { whole }) },
        }
        lists.put(second)
      })
    }
  })
  tellOfChange()
  return { list, copies: [...copies.values()] }
}

// Deletes a second book. The scores that it shares with the first are taken out
// of it, as it would else stay in the library as a list of them.
export async function deleteSecondBook({
  list,
  copies,
}: SecondBook): Promise<void> {
  await deleteScores(copies)
  await changeList(list, (second) => ({
    ...second,
    scores: second.scores.filter((id) => copies.includes(id)),
  }))
}

// Makes a book of each list that holds the pieces of one and doesn't say so,
// as those do from before the library showed a book as one row, and of the
// pieces of a book whose list was deleted.
export function gatherBooks(): Promise<void> {
  return storeBooks(booksToGather)
}

// Makes a book again of each list that was one.
export function gatherAgain(): Promise<void> {
  return storeBooks(booksToGatherAgain)
}

// Stores the books that are found among what the library holds.
async function storeBooks(
  booksIn: (library: ToGather) => ScoreList[],
): Promise<void> {
  const stores = [LISTS, BOOKS, 'pieces', 'listed', 'sources']
  await change(stores, (transaction) => {
    const all = <Record>(name: string): IDBRequest<Record[]> =>
      transaction.objectStore(name).getAll()
    const lists = all<ScoreList>(LISTS)
    const books = all<StoredBook>(BOOKS)
    const pieces = all<StoredPiece>('pieces')
    const listed = all<Listed>('listed')
    const read = transaction.objectStore('sources').getAllKeys()
    read.onsuccess = () => {
      const gathered = booksIn({
        lists: lists.result,
        books: books.result,
        pieces: pieces.result,
        listed: listed.result,
        fromPages: new Set(read.result.map(String)),
      })
      for (const book of gathered) transaction.objectStore(LISTS).put(book)
    }
  })
}
