import {
  cutOver,
  cutsFrom,
  cutUnder,
  inOrder,
  partsOfCuts,
  titlesOf,
  type Book,
  type KeptCut,
  type Place,
} from '@gakufu/pages'
import { nameThatFits } from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import { newId } from '../db.ts'
import { Icon } from '../icons.tsx'
import { listAddress } from '../lists.ts'
import { useScoreDress } from '../settings.ts'
import { piecesOf, saveCuts } from './changeBooks.ts'
import { CutLine } from './CutLine.tsx'
import { CutPage } from './CutPage.tsx'
import { PagesWorker } from './drawing.ts'

const NOT_STORED = 'The cuts couldn’t be stored. Reload the page.'
const NOT_LOOKED = 'The page couldn’t be looked at. Reload it.'

function isBefore(one: Place, other: Place): boolean {
  return one.page < other.page || (one.page === other.page && one.y < other.y)
}

function isSame(one: Place, other: Place): boolean {
  return one.page === other.page && one.y === other.y
}

// A book's pages under each other, to be cut into its pieces: a press where
// one starts cuts there, and each cut is a score at once, named after the book
// and numbered until it is given a name of its own.
export function CutScreen(props: { book: Book }) {
  const [book, setBook] = useState(props.book)
  const [cuts, setCuts] = useState<KeptCut[]>()
  // The piece whose end the next press says.
  const [ending, setEnding] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const [worker] = useState(() => new PagesWorker())
  const column = useRef<HTMLOListElement>(null)
  const saving = useRef(Promise.resolve())
  const dress = useScoreDress()

  useEffect(() => () => worker.end(), [worker])
  useEffect(() => {
    document.title = `${book.name} · Gakufu`
  }, [book.name])
  useEffect(() => {
    piecesOf(props.book.id).then(
      (pieces) => {
        const made = pieces
          .filter(({ cut }) => cut)
          .map(({ id, title, cut, parts = [] }) => ({
            id,
            parts,
            ...(cut === 'named' && { title }),
          }))
        setCuts(cutsFrom(made, props.book.pages))
      },
      () => setProblem(NOT_STORED),
    )
  }, [props.book])

  // Stores the cuts as they now are, each time after the time before.
  function store(book: Book, cuts: KeptCut[]) {
    saving.current = saving.current
      .then(() => saveCuts(book, cuts))
      .catch(() => setProblem(NOT_STORED))
  }

  function change(made: KeptCut[]) {
    const ordered = inOrder(made)
    setCuts(ordered)
    store(book, ordered)
  }

  function changeOne(id: string, made: (cut: KeptCut) => KeptCut) {
    change((cuts ?? []).map((cut) => (cut.id === id ? made(cut) : cut)))
  }

  // Cuts where a page was pressed: in the empty paper over what is there, or
  // under it where a piece is to end.
  async function press(page: number, y: number) {
    const pressed = book.pages[page]
    if (!pressed || !cuts) return
    setProblem(undefined)
    const isEmpty = await worker
      .look(book, pressed)
      .catch(() => setProblem(NOT_LOOKED))
    if (!isEmpty) return
    const rows = isEmpty.length / pressed.height
    const find = ending ? cutUnder : cutOver
    const at = {
      page,
      y: Math.round(find(isEmpty, Math.floor(y * rows)) / rows),
    }
    if (!ending) {
      if (cuts.some(({ start }) => isSame(start, at))) return
      change([...cuts, { id: newId(), start: at }])
      return
    }
    setEnding(undefined)
    changeOne(ending, (cut) =>
      isBefore(cut.start, at) ? { ...cut, end: at } : cut,
    )
  }

  // The place on the pages that a pointer is over.
  function placeUnder(clientY: number): Place | undefined {
    const rows = [...(column.current?.children ?? [])]
    const page = rows.findIndex((row) => {
      const { top, bottom } = row.getBoundingClientRect()
      return clientY >= top && clientY <= bottom
    })
    const box = rows[page]?.getBoundingClientRect()
    const height = book.pages[page]?.height
    if (!box || height === undefined) return undefined
    return { page, y: Math.round(((clientY - box.top) / box.height) * height) }
  }

  if (!cuts) {
    return (
      problem && (
        <main className="library">
          <p className="problem" role="alert">
            {problem}
          </p>
        </main>
      )
    )
  }

  const [first] = cuts
  const titles = titlesOf(cuts, book.name)
  const parts = partsOfCuts(cuts, book.pages).flat()
  const endingTitle = titles[cuts.findIndex(({ id }) => id === ending)]
  return (
    <main className="library cut-page">
      <header>
        <a
          className="tool"
          href="#/"
          aria-label="Back to the library"
          title="Library"
        >
          <Icon name="back" />
        </a>
        <input
          aria-label="Name"
          defaultValue={book.name}
          maxLength={80}
          autoComplete="off"
          onBlur={(event) => {
            const name = event.target.value.trim()
            if (!name) event.target.value = book.name
            else if (name !== book.name) {
              setBook({ ...book, name })
              store({ ...book, name }, cuts)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        {first && (
          <button
            className="primary"
            onClick={() => {
              location.hash = listAddress(book.id, first.id)
            }}
          >
            Read
          </button>
        )}
        <p role="status">
          {ending
            ? `Press where “${endingTitle}” ends.`
            : 'Press where each piece starts.'}
          {ending && (
            <button onClick={() => setEnding(undefined)}>Cancel</button>
          )}
        </p>
      </header>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <ol className="book-pages" ref={column} {...dress}>
        {book.pages.map((page, index) => (
          <CutPage
            key={page.number}
            worker={worker}
            book={book}
            page={page}
            index={index}
            parts={parts.filter((part) => part.page === index)}
            isCut={cuts.length > 0}
            onPress={(y) => void press(index, y)}
            onFailed={() => setProblem(NOT_LOOKED)}
          >
            {cuts.map((cut, at) => {
              const title = titles[at] ?? ''
              return (
                <CutLine
                  key={cut.id}
                  title={title}
                  cut={cut}
                  page={index}
                  height={page.height}
                  placeUnder={placeUnder}
                  isEnding={ending === cut.id}
                  onMoved={(moved) =>
                    changeOne(cut.id, () => ({ ...cut, ...moved }))
                  }
                  onNamed={(typed) => {
                    const { title: _, ...unnamed } = cut
                    const name = nameThatFits('title', typed)
                    changeOne(cut.id, () =>
                      name ? { ...cut, title: name } : unnamed,
                    )
                  }}
                  onEnding={() => {
                    if (!cut.end) return setEnding(cut.id)
                    const { end: _, ...endless } = cut
                    changeOne(cut.id, () => endless)
                  }}
                  onRemoved={() => {
                    if (ending === cut.id) setEnding(undefined)
                    change(cuts.filter(({ id }) => id !== cut.id))
                  }}
                />
              )
            })}
          </CutPage>
        ))}
      </ol>
    </main>
  )
}
