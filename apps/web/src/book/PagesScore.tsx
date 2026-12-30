import { textThatFits, type ImportReport } from '@gakufu/core'
import {
  sizeOf,
  type BookPage,
  type PagesPiece,
  type Part,
} from '@gakufu/pages'
import { useState } from 'react'
import type { StoredBook } from '../db.ts'
import { Icon } from '../icons.tsx'
import { Opener, Popover } from '../Popover.tsx'
import { bookAddress } from './address.ts'
import { loadBook } from './books.ts'
import { changePiece, duplicatePiece, piecesOf } from './changeBooks.ts'
import { PagesFailed } from './drawing.ts'
import { pagesInWords, sizeInWords } from './inWords.ts'
import { ReadIntoNotes } from './ReadIntoNotes.tsx'
import type { Shown } from './showPages.ts'
import { hasAsItCame } from './packs.ts'
import { useHere } from './useHere.tsx'
import { usePdfExport } from './usePdfExport.tsx'

const NOT_DONE = 'It couldn’t be stored. Reload the page.'
const AS_THEY_CAME =
  'To turn a page or see it as it was, use the device that took it.'
const IS_CUT = 'A piece is cut on it. Join the pieces, then turn it.'

// Everything about an open score that is pages: what it is called, its pages,
// what is done with it, and which of its pages are shown as they were before
// they were cleaned.
export function PagesScore(props: {
  piece: PagesPiece
  book: StoredBook
  parts: Part[]
  // What the screen shows.
  inSight: Shown[]
  // Whether anything is written on its pages.
  isWrittenOn: boolean
  onPiece: (piece: PagesPiece) => void
  onGo: (part: number) => void
  // Shows pages of the book as they were, or cleaned.
  onAsItWas: (pages: number[], asItWas: boolean) => Promise<void>
  onTurn: (page: number) => Promise<void>
  // It was read into a score of notes.
  onRead: (id: string, report: ImportReport) => void
}) {
  const { piece, book, parts, inSight, onPiece } = props
  const [problem, setProblem] = useState<string>()
  const [isTurning, setTurning] = useState(false)
  const here = useHere([piece.id], run)
  const pdf = usePdfExport(run, async () => ({ book, piece }))

  // Its pages in order, each by the first of its parts.
  const pages = [...new Set(parts.map(({ page }) => page))]
  const numbered = inSight
    .filter(({ index }, at) => inSight[at - 1]?.index !== index)
    .map(({ index, page }) => ({ index, page, name: pages.indexOf(index) + 1 }))
  // How a page came is only on the device that took it, unless it is shown so.
  const isHereAsItCame = (page: BookPage) =>
    !book.isBrought || hasAsItCame(book, page)
  const cleaned = numbered.filter(
    ({ page }) => page.cleaned && isHereAsItCame(page),
  )
  const toTurn = numbered.filter(
    ({ page }) => (page.cleaned || page.isPicture) && isHereAsItCame(page),
  )
  const ofBook = book.pages.flatMap((page, index) =>
    page.cleaned && isHereAsItCame(page) ? [index] : [],
  )
  const current = numbered[0]?.name ?? 1

  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    try {
      await work()
    } catch (error) {
      setProblem(error instanceof PagesFailed ? error.message : NOT_DONE)
    }
  }

  async function change(how: Parameters<typeof changePiece>[1]) {
    const stored = await changePiece(piece.id, how)
    if (stored) onPiece(stored.piece)
  }

  function name(field: 'title' | 'composer', input: HTMLInputElement) {
    const typed = textThatFits(field, input.value.trim())
    if (field === 'title' && !typed) input.value = piece.title
    else if (typed !== piece[field]) {
      void run(async () => {
        await change({ [field]: typed })
      })
    }
  }

  // Why a page can't be turned, if it can't: a piece would be of another part
  // of it.
  async function whyNotTurned(index: number): Promise<string | undefined> {
    const stored = await loadBook(book.id)
    const places = (stored?.cutting?.pieces ?? []).flatMap(
      ({ start, end = start }) => [start, end],
    )
    if (places.some(({ page, y }) => page === index && y > 0)) return IS_CUT
    const height = stored?.pages[index]?.height ?? 0
    // A copy of a piece, or one whose cut was taken away since.
    const partOfIt = (await piecesOf(book.id)).find(({ parts = [] }) =>
      parts.some(
        ({ page, top, bottom }) =>
          page === index && (top > 0 || bottom < height),
      ),
    )
    return (
      partOfIt &&
      `“${partOfIt.title}” is a part of it. Delete that, then turn it.`
    )
  }

  async function turn(index: number) {
    setTurning(true)
    try {
      const why = await whyNotTurned(index)
      if (why) setProblem(why)
      else await props.onTurn(index)
    } finally {
      setTurning(false)
    }
  }

  const fields = [
    { field: 'title', label: 'Title' },
    { field: 'composer', label: 'Composer' },
  ] as const
  return (
    <Popover
      id="this-score"
      title="This score"
      about="pages"
      refusal={
        problem && (
          <div className="refusal">
            <p className="problem" role="alert">
              {problem}
            </p>
          </div>
        )
      }
      onClose={() => setProblem(undefined)}
    >
      <p className="detail">
        {pagesInWords(pages.length)}
        {!piece.parts && ` · ${sizeInWords(sizeOf(book))}`}
        {here.standing}
      </p>
      {fields.map(({ field, label }) => (
        <label key={field} className="field">
          <span>{label}</span>
          <input
            key={piece[field]}
            defaultValue={piece[field]}
            autoComplete="off"
            onBlur={(event) => name(field, event.currentTarget)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>
      ))}
      {pages.length > 1 && (
        <label className="field">
          <span>Page, of {pages.length}</span>
          <input
            key={current}
            type="number"
            min={1}
            max={pages.length}
            defaultValue={current}
            onChange={(event) => {
              const page = pages[event.target.valueAsNumber - 1]
              const part = parts.findIndex((one) => one.page === page)
              if (part !== -1) props.onGo(part)
            }}
          />
        </label>
      )}
      <div className="actions">
        <button className="tool" onClick={() => void run(pdf.start)}>
          Export PDF
        </button>
        <button
          className="tool"
          onClick={() =>
            void run(async () => {
              const id = await duplicatePiece(piece.id)
              location.hash = `#/score/${encodeURIComponent(id)}`
            })
          }
        >
          Duplicate
        </button>
        {here.items.map(({ label, run }) => (
          <button key={label} className="tool" onClick={run}>
            {label}
          </button>
        ))}
        <button
          className="tool"
          onClick={() => {
            location.hash = bookAddress(book.id)
          }}
        >
          Cut into pieces
        </button>
      </div>
      {pdf.said && <p role="status">{pdf.said}</p>}
      {here.said}
      {props.isWrittenOn && (
        <label className="check">
          <input
            type="checkbox"
            checked={!piece.hidesMarks}
            onChange={(event) => {
              const hidesMarks = !event.target.checked
              void run(() => change({ hidesMarks }))
            }}
          />
          <span>Marks</span>
        </label>
      )}
      <ReadIntoNotes
        piece={piece}
        book={book}
        parts={parts}
        onRead={props.onRead}
      />
      {ofBook.length > 0 && (
        <fieldset className="kind">
          <legend>As it was</legend>
          {cleaned.map(({ index, page, name }) => (
            <label key={index} className="check">
              <input
                type="checkbox"
                checked={page.asItWas === true}
                onChange={(event) => {
                  const { checked } = event.target
                  void run(() => props.onAsItWas([index], checked))
                }}
              />
              <span>Page {name}</span>
            </label>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={ofBook.every((index) => book.pages[index]?.asItWas)}
              onChange={(event) => {
                const { checked } = event.target
                void run(() => props.onAsItWas(ofBook, checked))
              }}
            />
            <span>Whole book</span>
          </label>
        </fieldset>
      )}
      {numbered.some(({ page }) => !isHereAsItCame(page)) && (
        <p>{AS_THEY_CAME}</p>
      )}
      {toTurn.length > 0 && (
        <fieldset>
          <legend>Turn</legend>
          <div className="actions">
            {toTurn.map(({ index, name }) => (
              <button
                key={index}
                className="tool"
                disabled={isTurning}
                onClick={() => void run(() => turn(index))}
              >
                Page {name}
              </button>
            ))}
          </div>
          {isTurning && <p role="status">Cleaning it again…</p>}
        </fieldset>
      )}
      <fieldset className="of-the-app">
        <legend>For every score</legend>
        <Opener popover="options" className="aside">
          <Icon name="sliders" />
          Options
        </Opener>{' '}
        <Opener popover="help" className="aside">
          <Icon name="help" />
          Help
        </Opener>
      </fieldset>
    </Popover>
  )
}
