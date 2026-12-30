import { useState } from 'react'
import { deleteScore, type Listed } from '../db.ts'
import { loadPages } from '../lazy.ts'
import { Menu, type MenuItem } from '../Menu.tsx'
import { bookAddress } from './address.ts'
import { loadBook, loadPiece } from './books.ts'
import { ON_THIS_DEVICE, pagesInWords } from './inWords.ts'
import { usePdfExport } from './usePdfExport.tsx'

const GONE = 'It is no longer in the library.'

// One score of the library that is pages, as a row like any score's: a link
// that opens it, and a menu of what else is done with it from here.
export function PagesRow(props: {
  listed: Listed
  // Whether a place keeps the library's other scores.
  hasPlace: boolean
  onChanged: () => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { listed, onChanged, onDeleted } = props
  const { id, title, pages = 0 } = listed
  const [problem, setProblem] = useState<string>()
  // The copy last made of the score, while it can still be taken back.
  const [copy, setCopy] = useState<string>()
  const pdf = usePdfExport(run)

  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setCopy(undefined)
    try {
      await work()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  async function read() {
    const stored = await loadPiece(id)
    const book = stored && (await loadBook(stored.piece.book))
    if (!book) throw new Error(GONE)
    return { book, piece: stored.piece }
  }

  const items: MenuItem[] = [
    {
      label: 'Cut into pieces',
      run: () =>
        void run(async () => {
          location.hash = bookAddress((await read()).book.id)
        }),
    },
    {
      label: 'Duplicate',
      run: () =>
        void run(async () => {
          const { duplicatePiece } = await loadPages()
          setCopy(await duplicatePiece(id))
          await onChanged()
        }),
    },
    {
      label: 'Export PDF',
      run: () =>
        void run(async () => {
          const { book, piece } = await read()
          await pdf.start(book, piece)
        }),
    },
    {
      label: 'Delete',
      run: () =>
        void run(async () => {
          await deleteScore(id)
          await onDeleted()
        }),
    },
  ]

  return (
    <li>
      <a
        href={`#/score/${encodeURIComponent(id)}`}
        // The second click of a double click on a menu's item falls on the
        // row the menu was over.
        onClick={(event) => {
          if (event.detail > 1) event.preventDefault()
        }}
      >
        <span className="title">{title}</span>
        <span className="detail">
          {pagesInWords(pages)}
          {' · '}
          {new Date(listed.updated).toLocaleDateString()}
          {props.hasPlace && ` · ${ON_THIS_DEVICE}`}
        </span>
      </a>
      <Menu
        label={`More for ${title}`}
        items={items}
        onOpen={() => undefined}
      />
      {problem && (
        <p className="row-note problem" role="alert">
          {problem}
        </p>
      )}
      {copy && (
        <p className="row-note" role="status">
          Duplicated.{' '}
          <button
            onClick={() =>
              void run(async () => {
                await deleteScore(copy)
                await onChanged()
              })
            }
          >
            Undo
          </button>
        </p>
      )}
      {pdf.said && (
        <p className="row-note" role="status">
          {pdf.said}
        </p>
      )}
    </li>
  )
}
