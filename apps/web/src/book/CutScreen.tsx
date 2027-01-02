import type { ImportReport } from '@gakufu/core'
import {
  cutAt,
  namesIn,
  partsBetween,
  partsOfPieces,
  placesIn,
  titleIn,
  withScore,
  type Cutting,
  type Place,
} from '@gakufu/pages'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { newId } from '../db.ts'
import { HelpWithKeys } from '../HelpPopover.tsx'
import { listAddress } from '../lists.ts'
import { ScrollBox } from '../ScrollBox.tsx'
import { useBoxesLeftBefore } from '../takenBefore.ts'
import { CutElsewhere, dropBook } from './changeBooks.ts'
import { CutHead } from './CutHead.tsx'
import {
  CutPiece,
  handleOf,
  movedHeld,
  type ChangePieces,
  type Held,
} from './CutPiece.tsx'
import {
  inTurn,
  storeCutting,
  storePieces,
  storeRead,
  type OpenBook,
} from './cutting.ts'
import { hasOneStaff, likelyInstrument } from './instruments.ts'
import { OneStaffField } from './OneStaffField.tsx'
import { PagePictures } from './pagePictures.ts'
import { ReadingStatus } from './ReadingStatus.tsx'
import { placeOn, Strips } from './Strips.tsx'
import { useReading } from './useReading.ts'

const NOT_STORED = 'The browser couldn’t store the pieces. Make room for them.'
const CUT_ELSEWHERE =
  'The pieces were changed in another tab. Reload to see them.'
const NOT_DRAWN = 'A page didn’t draw. Close other tabs, then reload.'

function whyNotStored(error: unknown): string {
  return error instanceof CutElsewhere ? CUT_ELSEWHERE : NOT_STORED
}

// The place whose button a pointer has come to with the handle it holds: the
// farthest it is past, over the handle's row or under it, or nothing while it
// is at neither.
function placeUnder(
  rows: HTMLElement,
  { id, which }: Held,
  y: number,
): Place | undefined {
  const row = rows.querySelector(`[data-piece="${id}"] .piece-${which}`)
  if (!row) return undefined
  const { top, bottom } = row.getBoundingClientRect()
  const buttons = [...rows.querySelectorAll<HTMLElement>('[data-place]')].map(
    (button) => {
      const box = button.getBoundingClientRect()
      return { button, y: (box.top + box.bottom) / 2 }
    },
  )
  const found =
    y < top
      ? buttons.find((one) => one.y >= y && one.y < top)
      : buttons.findLast((one) => one.y <= y && one.y > bottom)
  return found && placeOn(found.button)
}

function unreadOf(count: number): string {
  return count === 1
    ? '1 piece wasn’t read. It is still ticked.'
    : `${count} pieces weren’t read. They are still ticked.`
}

// The pages of a book, cut into its pieces. The cuts it proposes are put right
// here and the pieces ticked and named, and then each that is ticked is made a
// score: pages of the book, where that is in the library, or else notes. All of
// it is stored as it is changed.
export function CutScreen(props: {
  opened: OpenBook
  // A piece that is read alone is opened, as a score from one file is.
  onImported: (id: string, report: ImportReport) => void
}) {
  const { book, isKept } = props.opened
  const { pages } = book
  const does = isKept ? 'Keep' : 'Read'
  const [cutting, setCutting] = useState(props.opened.cutting)
  const { name, pieces, instrument = likelyInstrument(pages) } = cutting
  // Why pieces were not read, by the piece.
  const [unread, setUnread] = useState(new Map<string, string>())
  const [problem, setProblem] = useState<string>()
  const [isKeeping, setKeeping] = useState(false)
  const { reading, read, cancel } = useReading()
  const isBusy = isKeeping || reading !== undefined
  const [pictures] = useState(
    () => new PagePictures(book, () => setProblem(NOT_DRAWN)),
  )
  const rows = useRef<HTMLOListElement>(null)
  const [held, setHeld] = useState<Held>()
  // The piece whose end the next press says.
  const [ending, setEnding] = useState<string>()
  // What the keyboard is to stay on once a cut has been made, moved, or taken
  // away.
  const next = useRef<string>(undefined)
  useBoxesLeftBefore()

  useEffect(() => () => pictures.end(), [pictures])
  useEffect(() => {
    document.title = `${name} · Gakufu`
  }, [name])
  useEffect(() => {
    if (!next.current) return
    rows.current?.querySelector<HTMLElement>(next.current)?.focus()
    next.current = undefined
  })
  const { opened } = props
  useEffect(() => {
    if (cutting === opened.cutting) return
    storeCutting(opened.book.id, cutting).catch((error: unknown) =>
      setProblem(whyNotStored(error)),
    )
  }, [cutting, opened])

  const places = useMemo(() => placesIn(pages), [pages])
  const names = namesIn(pieces)
  const ticked = pieces.filter(({ isTicked }) => isTicked)
  // “All” leaves a piece alone that was read.
  const isForAll = ({ score }: { score?: string }) =>
    isKept || score === undefined
  const asksInstrument =
    !isKept &&
    partsOfPieces(pieces, pages).some(
      (parts, index) => pieces[index]?.isTicked && hasOneStaff(pages, parts),
    )

  const change = (changes: Partial<Cutting>) =>
    setCutting((before) => ({ ...before, ...changes }))

  const changePieces = useCallback<ChangePieces>((made, focus) => {
    if (focus !== undefined) {
      next.current = focus
      setEnding(undefined)
    }
    setCutting((before) => {
      const pieces = made(before.pieces)
      return pieces === before.pieces ? before : { ...before, pieces }
    })
  }, [])

  const cut = useCallback(
    (place: Place) => {
      const id = newId()
      changePieces(
        (pieces) => cutAt(pieces, place, id),
        handleOf({ id, which: 'start' }),
      )
    },
    [changePieces],
  )

  // The list has the pointer from when a handle is pressed: a piece that moves
  // would lose it.
  const hold = useCallback((held: Held, event: React.PointerEvent) => {
    rows.current?.setPointerCapture(event.pointerId)
    setHeld(held)
  }, [])

  const askEnd = useCallback(
    (id: string) => setEnding((before) => (before === id ? undefined : id)),
    [],
  )

  async function keep() {
    setProblem(undefined)
    setKeeping(true)
    try {
      await storePieces(book.id, cutting)
      location.hash = listAddress(book.id)
    } catch (error) {
      setProblem(whyNotStored(error))
      setKeeping(false)
    }
  }

  async function readTicked() {
    const parts = partsOfPieces(pieces, pages)
    const asked = pieces.flatMap(({ id, isTicked }, index) =>
      isTicked
        ? [
            {
              id,
              title: titleIn(name, names[index] ?? ''),
              parts: parts[index] ?? [],
            },
          ]
        : [],
    )
    const left = pieces.filter(
      ({ isTicked, score }) => !isTicked && score === undefined,
    )
    const isInList =
      pieces.filter(({ isTicked, score }) => isTicked || score !== undefined)
        .length > 1
    let only: { id: string; report: ImportReport } | undefined
    let failed = 0
    setProblem(undefined)
    setUnread(new Map())
    try {
      // What is read is stored as part of this.
      await storeCutting(book.id, { ...cutting, instrument })
      const isRead = await read(
        book,
        asked,
        asksInstrument ? instrument : undefined,
        {
          onMade: async (index, made) => {
            const id = asked[index]?.id
            if (id === undefined) return
            await storeRead(book.id, { piece: id, score: made.id }, isInList)
            changePieces((pieces) => withScore(pieces, id, made.id))
            only = made
          },
          onUnread: (index, why) => {
            const id = asked[index]?.id
            if (id === undefined) return
            failed += 1
            setUnread((before) => new Map(before).set(id, why))
          },
        },
      )
      if (!isRead) return
      if (failed > 0) return setProblem(unreadOf(failed))
      // The book stays while it has pieces that were not read, to be gone back
      // to.
      if (left.length === 0) await inTurn(() => dropBook(book.id))
      if (!isInList && only) props.onImported(only.id, only.report)
      else if (left.length > 0) location.hash = listAddress(book.id)
      else location.replace(listAddress(book.id))
    } catch (error) {
      if (error instanceof CutElsewhere) setProblem(CUT_ELSEWHERE)
      else setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  const [first] = pieces
  const before = first ? partsBetween(undefined, first.start, pages) : []
  const canCut = !isBusy && ending === undefined
  const made = pieces.filter(({ score }) => score !== undefined)
  return (
    <main className="library cut-page" data-help="pages">
      <CutHead
        name={name}
        does={does}
        ticked={ticked.length}
        of={pieces.filter(isForAll).length}
        isBusy={isBusy}
        problem={problem}
        list={made.length > 1 ? listAddress(book.id) : undefined}
        onName={(name) => change({ name })}
        onTickAll={(isTicked) =>
          changePieces((pieces) =>
            pieces.map((piece) => ({
              ...piece,
              isTicked: isTicked && isForAll(piece),
            })),
          )
        }
        onMake={() => void (isKept ? keep() : readTicked())}
        onCancel={isKept ? undefined : cancel}
      >
        {asksInstrument && (
          <OneStaffField
            instrument={instrument}
            isBusy={isBusy}
            onInstrument={(instrument) => change({ instrument })}
          />
        )}
        {reading && <ReadingStatus reading={reading} />}
      </CutHead>
      <ScrollBox>
        <p className="hint">
          Each piece is a score. Press between lines to cut.
        </p>
        <ol
          className="pieces"
          ref={rows}
          onPointerMove={(event) => {
            if (!held || !rows.current) return
            const place = placeUnder(rows.current, held, event.clientY)
            if (!place) return
            changePieces((pieces) => movedHeld(pieces, held, place, places))
          }}
          onLostPointerCapture={() => setHeld(undefined)}
        >
          {before.length > 0 && (
            <li className="left">
              <Strips
                parts={before}
                isAPiece={false}
                pages={pages}
                pictures={pictures}
                press={canCut ? 'Cut' : undefined}
                onPress={cut}
              />
            </li>
          )}
          {pieces.map((piece, index) => (
            <CutPiece
              key={piece.id}
              piece={piece}
              next={pieces[index + 1]?.start}
              name={names[index] ?? ''}
              isFirst={index === 0}
              does={does}
              isBusy={isBusy}
              isEnding={!isBusy && ending === piece.id}
              canCut={canCut}
              why={unread.get(piece.id)}
              pages={pages}
              places={places}
              pictures={pictures}
              onChange={changePieces}
              onHold={hold}
              onCut={cut}
              onEnding={askEnd}
            />
          ))}
        </ol>
      </ScrollBox>
      <HelpWithKeys />
    </main>
  )
}
