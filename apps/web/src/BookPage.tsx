import type { ImportReport } from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import { BookHead, type Reading } from './BookHead.tsx'
import { BookPiece, type Outcome } from './BookPiece.tsx'
import {
  cutAt,
  joined,
  movedTo,
  namesIn,
  partsOf,
  titleIn,
  type Piece,
} from './bookPieces.ts'
import { INSTRUMENT_NAMES } from './instrument.ts'
import { listAddress } from './lists.ts'
import { closeBook, keepBook, type OpenBook } from './openBook.ts'
import { readBook } from './readBook.ts'

// The line that begins the piece whose handle a pointer has hold of, once the
// pointer is at this height: the farthest gap it is past, over the piece's
// head or under it, or nothing while it is at neither.
function lineUnder(
  rows: HTMLElement,
  id: number,
  y: number,
): number | undefined {
  const head = rows.querySelector(`[data-piece="${id}"] .piece-head`)
  if (!head) return undefined
  const { top, bottom } = head.getBoundingClientRect()
  const gaps = [...rows.querySelectorAll<HTMLElement>('[data-line]')].map(
    (gap) => {
      const box = gap.getBoundingClientRect()
      return { line: Number(gap.dataset.line), y: (box.top + box.bottom) / 2 }
    },
  )
  if (y < top) return gaps.find((gap) => gap.y >= y && gap.y < top)?.line
  return gaps.findLast((gap) => gap.y <= y && gap.y > bottom)?.line
}

function unreadOf(count: number): string {
  return count === 1
    ? '1 piece wasn’t read. It is still ticked.'
    : `${count} pieces weren’t read. They are still ticked.`
}

// The pages of a book, cut into the pieces that are to be read. The cuts are
// put right here, the pieces ticked and named, and those that are ticked are
// read, each a score of its own.
export function BookPage(props: {
  book: OpenBook
  // A piece that is read alone is opened, as a score from one file is.
  onImported: (id: string, report: ImportReport) => void
}) {
  // The book as it is now. It is held outside the page too, for when the page
  // is left and gone back to.
  const [book, setBook] = useState(props.book)
  const { name, pages, pieces, made, urls } = book
  const [instrument, setInstrument] = useState(() =>
    pages.some((page) => page.lines.some(({ staves }) => staves > 1))
      ? INSTRUMENT_NAMES.piano
      : INSTRUMENT_NAMES.recorder,
  )
  // Why pieces were not read, by the piece.
  const [unread, setUnread] = useState(new Map<number, string>())
  const [problem, setProblem] = useState<string>()
  const [reading, setReading] = useState<Reading>()
  const stop = useRef<AbortController>(undefined)
  const rows = useRef<HTMLOListElement>(null)
  // The piece whose handle a pointer has hold of.
  const [held, setHeld] = useState<number>()
  // What the keyboard is to stay on once a cut has been made, moved, or taken
  // away.
  const next = useRef<string>(undefined)

  useEffect(() => {
    document.title = `${name} · Gakufu`
  }, [name])
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => {
    if (!next.current) return
    rows.current?.querySelector<HTMLElement>(next.current)?.focus()
    next.current = undefined
  })

  const lines = pages.flatMap((page) => page.lines)
  const names = namesIn(pieces)
  const parts = partsOf(pieces, pages)
  const ticked = pieces.filter(({ isTicked }) => isTicked)
  const hasOneStaff = pieces.some(
    ({ isTicked, first }, index) =>
      isTicked &&
      lines
        .slice(first, pieces[index + 1]?.first)
        .some(({ staves }) => staves === 1),
  )

  function change(changes: Partial<OpenBook>) {
    const changed = { ...book, ...changes }
    setBook(changed)
    keepBook(changed)
  }

  function changeCuts(changed: Piece[], focus: string | undefined) {
    next.current = focus
    change({ pieces: changed })
  }

  function changePiece(id: number, changes: Partial<Piece>) {
    change({
      pieces: pieces.map((piece) =>
        piece.id === id ? { ...piece, ...changes } : piece,
      ),
    })
  }

  function cut(line: number) {
    const changed = cutAt(pieces, line)
    const piece = changed.find(({ first }) => first === line)
    changeCuts(changed, piece && `[data-piece="${piece.id}"] .handle`)
  }

  function outcomeOf(piece: Piece): Outcome | undefined {
    const why = unread.get(piece.id)
    if (why !== undefined) return { why }
    const score = made.find(({ first }) => first === piece.first)
    if (!score || piece.isTicked) return undefined
    return { address: `#/score/${encodeURIComponent(score.id)}` }
  }

  async function read() {
    const stopped = new AbortController()
    const { signal } = stopped
    stop.current = stopped
    const asked = pieces.flatMap((piece, index) =>
      piece.isTicked
        ? [{ piece, name: names[index] ?? '', parts: parts[index] ?? [] }]
        : [],
    )
    const isInList = made.length + asked.length > 1
    // The book as the reading leaves it, piece by piece.
    let now = book
    let failed = 0
    setProblem(undefined)
    setUnread(new Map())
    setReading({ names: asked.map((one) => one.name) })
    try {
      await readBook(
        asked.map((one) => ({
          title: titleIn(name, one.name),
          first: one.piece.first,
          parts: one.parts.flatMap(({ page, top, bottom }) => {
            const on = pages[page]
            return on ? [{ page: on, top, bottom }] : []
          }),
        })),
        {
          oneStaffPart: hasOneStaff ? instrument : undefined,
          list: isInList ? { id: book.list, name, made } : undefined,
        },
        signal,
        {
          onProgress: (progress) =>
            setReading((before) => before && { ...before, progress }),
          onMade: (index, score) => {
            const id = asked[index]?.piece.id
            now = {
              ...now,
              made: [...now.made, score],
              pieces: now.pieces.map((piece) =>
                piece.id === id ? { ...piece, isTicked: false } : piece,
              ),
            }
            setBook(now)
            // Once the page is left, another book may be open.
            if (!signal.aborted) keepBook(now)
          },
          onUnread: (index, why) => {
            const id = asked[index]?.piece.id
            if (id === undefined) return
            failed += 1
            setUnread((before) => new Map(before).set(id, why))
          },
        },
      )
      if (signal.aborted) return
      if (failed > 0) return setProblem(unreadOf(failed))
      closeBook()
      const [only] = now.made
      if (isInList) location.replace(listAddress(book.list))
      else if (only) props.onImported(only.id, only.report)
    } catch (error) {
      if (signal.aborted) return
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      if (stop.current === stopped) cancel()
    }
  }

  function cancel() {
    stop.current?.abort()
    stop.current = undefined
    setReading(undefined)
  }

  return (
    <main className="library book-page">
      <BookHead
        name={name}
        ticked={ticked.length}
        of={pieces.length}
        instrument={hasOneStaff ? instrument : undefined}
        reading={reading}
        problem={problem}
        list={made.length > 1 ? listAddress(book.list) : undefined}
        onName={(typed) => change({ name: typed })}
        onTickAll={(isTicked) =>
          change({ pieces: pieces.map((piece) => ({ ...piece, isTicked })) })
        }
        onInstrument={setInstrument}
        onRead={() => void read()}
        onCancel={cancel}
      />
      <p className="hint">Each piece is a score. Press between lines to cut.</p>
      <ol
        className="pieces"
        ref={rows}
        // The list has the pointer from when a handle is pressed: a piece
        // that moves would lose it.
        onPointerMove={(event) => {
          if (held === undefined || !rows.current) return
          const line = lineUnder(rows.current, held, event.clientY)
          if (line === undefined) return
          change({ pieces: movedTo(pieces, held, line, lines.length) })
        }}
        onLostPointerCapture={() => setHeld(undefined)}
      >
        {pieces.map((piece, index) => (
          <BookPiece
            key={piece.id}
            id={piece.id}
            name={names[index] ?? ''}
            isTicked={piece.isTicked}
            isFirst={index === 0}
            isBusy={reading !== undefined}
            outcome={outcomeOf(piece)}
            parts={parts[index] ?? []}
            pages={pages}
            urls={urls}
            onTick={(isTicked) => changePiece(piece.id, { isTicked })}
            onName={(typed) => changePiece(piece.id, { typed })}
            onCut={cut}
            onJoin={() =>
              changeCuts(
                joined(pieces, piece.id),
                `[data-line="${piece.first}"]`,
              )
            }
            onHold={(event) => {
              rows.current?.setPointerCapture(event.pointerId)
              setHeld(piece.id)
            }}
            onStep={(by) =>
              changeCuts(
                movedTo(pieces, piece.id, piece.first + by, lines.length),
                `[data-piece="${piece.id}"] .handle`,
              )
            }
          />
        ))}
      </ol>
    </main>
  )
}
