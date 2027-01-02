import { textThatFits, type ImportReport } from '@gakufu/core'
import {
  sizeOf,
  type BookPage,
  type PagesPiece,
  type Part,
} from '@gakufu/pages'
import { useState } from 'react'
import type { StoredBook } from '../db.ts'
import { found } from '../finding.ts'
import { APP_PAGES } from '../more/appPages.ts'
import { AppRow, MoreAbout } from '../more/AppSheet.tsx'
import { Finder } from '../more/Finder.tsx'
import { Items, Onward, pagesOf } from '../more/rows.tsx'
import { showMore } from '../more/Sheet.tsx'
import { TURN_INTO } from '../pieceItems.ts'
import { KeptMark } from '../Place.tsx'
import { Switch } from '../Setting.tsx'
import { TOOLS_PAGE, ToolsRow } from '../ToolsButton.tsx'
import { TypedField } from '../TypedField.tsx'
import { bookAddress } from './address.ts'
import { loadBook, loadPiece } from './books.ts'
import { NotBrought } from './bringing.ts'
import { changePiece, duplicatePiece, piecesOf } from './changeBooks.ts'
import { PagesFailed } from './drawing.ts'
import { pagesInWords, sizeInWords } from './inWords.ts'
import { pageItems } from './pageItems.ts'
import { ReadIntoNotes } from './ReadIntoNotes.tsx'
import type { Shown } from './showPages.ts'
import { hasAsItCame } from './packs.ts'
import { useHere } from './useHere.tsx'
import { usePdfExport } from './usePdfExport.tsx'

const NOT_DONE = 'It couldn’t be stored. Reload the page.'
const AS_THEY_CAME =
  'To turn a page or see it as it was, use the device that took it.'
const IS_CUT = 'A piece is cut on it. Join the pieces, then turn it.'

// The pages of the sheet, each by the name of the row that goes there.
const NAMED = 'Name and composer'
const PAGES = 'Pages as they came'

// The sheet about an open score that is pages: what is done with it, what it is
// called, its pages, and which of them are shown as they were before they were
// cleaned.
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
  // The panel closed with this said in it, or nothing.
  onClosed: (problem: string | undefined) => void
}) {
  const { piece, book, parts, inSight, onPiece } = props
  const [problem, setProblem] = useState<string>()
  const [isTurning, setTurning] = useState(false)
  const here = useHere([piece.id], run)
  // A name on its way to the library, which what reads the score there waits for.
  const [naming, setNaming] = useState(() => Promise.resolve())
  const pdf = usePdfExport(run, async () => ({ book, piece: await stored() }))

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
      await naming
      await work()
    } catch (error) {
      const isSaid = error instanceof PagesFailed || error instanceof NotBrought
      setProblem(isSaid ? error.message : NOT_DONE)
    }
  }

  async function change(how: Parameters<typeof changePiece>[1]) {
    const stored = await changePiece(piece.id, how)
    if (stored) onPiece(stored.piece)
  }

  function name(field: 'title' | 'composer', typed: string): boolean {
    if (field === 'title' && !typed) {
      setProblem('A score needs a title.')
      return false
    }
    setNaming(run(() => change({ [field]: textThatFits(field, typed) })))
    return true
  }

  // The score with the name it was just given.
  async function stored(): Promise<PagesPiece> {
    await naming
    return (await loadPiece(piece.id))?.piece ?? piece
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

  const items = pageItems({
    savePdf: () => void run(pdf.start),
    cut: () => {
      location.hash = bookAddress(book.id)
    },
    duplicate: () =>
      void run(async () => {
        const id = await duplicatePiece(piece.id)
        location.hash = `#/score/${encodeURIComponent(id)}`
      }),
  })
  const named = (
    <div className="settings">
      <TypedField
        label="Title"
        value={piece.title}
        onTyped={(typed) => name('title', typed)}
      />
      <TypedField
        label="Composer"
        value={piece.composer}
        onTyped={(typed) => name('composer', typed)}
      />
    </div>
  )
  // How the pages are shown: as they came, and turned.
  const shown = (
    <>
      {ofBook.length > 0 && (
        <fieldset className="settings">
          <legend>As it was</legend>
          {cleaned.map(({ index, page, name }) => (
            <Switch
              key={index}
              name={`Page ${name}`}
              isOn={page.asItWas === true}
              onTurn={(isOn) => void run(() => props.onAsItWas([index], isOn))}
            />
          ))}
          <Switch
            name="Whole book"
            isOn={ofBook.every((index) => book.pages[index]?.asItWas)}
            onTurn={(isOn) => void run(() => props.onAsItWas(ofBook, isOn))}
          />
        </fieldset>
      )}
      {numbered.some(({ page }) => !isHereAsItCame(page)) && (
        <p>{AS_THEY_CAME}</p>
      )}
      {toTurn.length > 0 && (
        <fieldset className="settings">
          <legend>Turn</legend>
          {toTurn.map(({ index, name }) => (
            <button
              key={index}
              type="button"
              className="setting"
              disabled={isTurning}
              onClick={() => void run(() => turn(index))}
            >
              <span>Page {name}</span>
            </button>
          ))}
          {isTurning && <p role="status">Cleaning it again…</p>}
        </fieldset>
      )}
    </>
  )
  const hasShown =
    ofBook.length > 0 ||
    toTurn.length > 0 ||
    numbered.some(({ page }) => !isHereAsItCame(page))
  return (
    <MoreAbout
      title={piece.title}
      beside={here.isSynced && <KeptMark />}
      pages={[
        ...pagesOf(items, {
          [TURN_INTO]: (
            <ReadIntoNotes
              piece={stored}
              book={book}
              parts={parts}
              onRead={props.onRead}
            />
          ),
        }),
        { name: NAMED, holds: named },
        ...(hasShown ? [{ name: PAGES, holds: shown }] : []),
        TOOLS_PAGE,
      ]}
      refusal={
        (problem || pdf.said || here.said) && (
          <div className="refusal">
            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
            {pdf.said && <p role="status">{pdf.said}</p>}
            {here.said}
          </div>
        )
      }
      onClose={() => {
        setProblem(undefined)
        props.onClosed(problem)
      }}
    >
      <Finder
        find={(text) =>
          found(APP_PAGES, text).map((thing) => ({
            thing,
            row: { title: thing.title },
          }))
        }
        onRun={({ way }) => showMore(...way)}
      >
        <p className="detail">
          {pagesInWords(pages.length)}
          {!piece.parts && ` · ${sizeInWords(sizeOf(book))}`}
          {here.where && ` · ${here.where}`}
        </p>
        <Items items={[...items, ...here.keeping]} />
        <div className="settings">
          {pages.length > 1 && (
            <label className="setting">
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
          {props.isWrittenOn && (
            <Switch
              name="Marks"
              isOn={!piece.hidesMarks}
              onTurn={(isOn) => void run(() => change({ hidesMarks: !isOn }))}
            />
          )}
          <Onward page={NAMED} />
          {hasShown && <Onward page={PAGES} />}
          <ToolsRow />
          <AppRow />
        </div>
      </Finder>
    </MoreAbout>
  )
}
