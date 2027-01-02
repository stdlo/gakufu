import type { ImportReport } from '@gakufu/core'
import {
  addedTurns,
  framed,
  isWrittenOn,
  partsOf,
  type Writing,
} from '@gakufu/pages'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { keepAwake } from '../awake.ts'
import type { StoredBook } from '../db.ts'
import { HelpEntries } from '../Help.tsx'
import { Help, useHelpKeys } from '../HelpPopover.tsx'
import { setFullScreen, useFullScreen } from '../fullScreen.ts'
import { goBackTo } from '../goingBack.ts'
import { enlargeByPinch } from '../larger.ts'
import { isCovered } from '../leaving.ts'
import {
  openNeighbour,
  turnToNeighbour,
  wayBack,
  type ReadIn,
} from '../ListSteps.tsx'
import { AppSheet } from '../more/AppSheet.tsx'
import { onSynced } from '../place.ts'
import { keepPlace, leftAt } from '../places.ts'
import { useScoreDress } from '../settings.ts'
import type { StoredPiece } from '../stored.ts'
import { loadBook, loadPiece } from './books.ts'
import { changeBook, keepTurned } from './changeBooks.ts'
import { PagesFailed, PagesNotHere, PagesWorker } from './drawing.ts'
import { hasAsItCame } from './packs.ts'
import { PageCanvas } from './PageCanvas.tsx'
import { PagesBar } from './PagesBar.tsx'
import { PagesScore } from './PagesScore.tsx'
import {
  screenOf,
  shownIn,
  shownScreens,
  type PlaceIn,
  type Shown,
} from './showPages.ts'
import { framedByMarks } from './useMarks.ts'
import { usePagesWriting } from './usePagesWriting.tsx'
import { useFingerTaps } from '../fingerTaps.ts'
import { useHand } from '../useHand.ts'
import { usePointer } from '../pointer.ts'
import { FootBar, FootButton } from '../FootBar.tsx'
import { useComing } from './useComing.ts'
import { useSight } from './useSight.ts'
import { useTouch } from './useTouch.ts'

const START: PlaceIn = { part: 0, from: 0 }
// Past every part, which is on the last screen.
const END: PlaceIn = { part: Infinity, from: 0 }

function placeLeft(id: string): PlaceIn {
  const at = leftAt(id) ?? 0
  return at === 'end' ? END : { part: at, from: 0 }
}

// How long what two fingers tapped did is said, in milliseconds.
const SAID_FOR = 1400
const UNDO_SAID = {
  nothing: 'Nothing to undo.',
  shown: 'Marks shown, nothing undone.',
  changed: 'Undone.',
}
const REDO_SAID = {
  nothing: 'Nothing to redo.',
  shown: 'Marks shown, nothing redone.',
  changed: 'Redone.',
}
const NOT_DRAWN = 'The page didn’t draw. Close other tabs, then reload.'
const NOT_READ = 'The pages couldn’t be read. Reload the page.'
const NOT_WRITTEN = 'What you write isn’t being stored. Reload the page.'

// The keys that turn the page. A pedal sends the arrows or the page keys.
const TURNS: Record<string, 1 | -1> = {
  PageDown: 1,
  ArrowRight: 1,
  ArrowDown: 1,
  ' ': 1,
  PageUp: -1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  )
}

// What is stored of something, or what is shown of it where that is the same, so
// that nothing is drawn anew for it.
function asBefore<T>(shown: T, stored: T): T {
  return JSON.stringify(shown) === JSON.stringify(stored) ? shown : stored
}

// A score that is pages of a book, open to be read: page after page, or two
// side by side. The bars go once a page is turned.
export function PagesScreen(props: {
  stored: StoredPiece
  // Given for a score read in a list: the list, and where the score is in it.
  list: ReadIn | undefined
  // A score of notes was read from it, and is to be opened.
  onImported: (id: string, report: ImportReport) => void
}) {
  const { list } = props
  const back = wayBack(list)
  const { id } = props.stored
  const [piece, setPiece] = useState(props.stored.piece)
  const [book, setBook] = useState<StoredBook>()
  const [worker] = useState(() => new PagesWorker())
  const isFull = useFullScreen()
  const isByTouch = usePointer() === 'touch'
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [place, setPlace] = useState(() => placeLeft(id))
  const [problem, setProblem] = useState<string>()
  // What its sheet had refused as it closed over it, until a page is turned.
  const [refusal, setRefusal] = useState<string>()
  // Whether the key that shows the page as it was is down.
  const [isAsked, setAsked] = useState(false)
  // What was written when the pages were last laid on their screens. They are
  // not laid anew under a hand that is writing.
  const [laidFor, setLaidFor] = useState<Writing['strokes']>(new Map())
  const sheet = useRef<HTMLDivElement>(null)
  const { sight, zoomed } = useSight(sheet)
  const dress = useScoreDress()
  const hand = useHand()
  // A hand that rests beside the pencil pinches nothing.
  useEffect(
    () =>
      sheet.current
        ? enlargeByPinch(sheet.current, ({ timeStamp }) =>
            hand.isPencilAtWork(timeStamp),
          )
        : undefined,
    [hand],
  )

  const parts = useMemo(() => book && partsOf(piece, book), [piece, book])
  const screens = useMemo(
    () =>
      book && parts && size.width > 0
        ? shownScreens(framedByMarks(book, laidFor), parts, size)
        : [],
    [book, parts, size, laidFor],
  )
  const now = screenOf(screens, place)
  const screen = screens[now] ?? []
  const inSight = useMemo(
    () => (screens[now] ?? []).map(({ page }) => page.number),
    [now, screens],
  )
  // The screen that is read, and drawn before they are turned to, the next one
  // and the one before. No other is held.
  const near = useMemo(
    () => [now, now + 1, now - 1].filter((index) => screens[index]),
    [now, screens],
  )

  useEffect(() => () => worker.end(), [worker])
  useEffect(() => {
    document.title = `${piece.title} · Gakufu`
  }, [piece.title])
  useEffect(() => keepAwake(), [])
  useEffect(
    () => keepPlace(id, place === END ? 'end' : place.part || undefined),
    [id, place],
  )

  function goTo(to: PlaceIn) {
    setRefusal(undefined)
    writing.putAway()
    setLaidFor(writing.strokesNow())
    setPlace(to)
  }

  // After the last page comes the first of the list's next score, before the
  // first page the last of the one before, and after the
  // last of all the bars are back, to go on from.
  // Gives back whether there was any.
  function turn(direction: 1 | -1): boolean {
    const first = screens[now + direction]?.[0]
    if (first) goTo({ part: first.part, from: first.from })
    return first !== undefined || turnToNeighbour(list, direction)
  }

  // A turn on the pages or by a key takes the bars away, and one by the bar not.
  function readOn(direction: 1 | -1) {
    if (screens.length > 0) setFullScreen(turn(direction))
  }

  const { isHeld, ignore, handlers } = useTouch({
    isLarger: sight !== undefined,
    onTurn: readOn,
    onMiddle: () => setFullScreen(!isFull),
  })

  const isOther = isHeld || isAsked
  const writing = usePagesWriting({
    piece,
    parts,
    onPiece: setPiece,
    element: sheet,
    size,
    screens,
    now,
    near,
    isAsked,
    isHeld,
    scale: sight?.scale ?? 1,
    zoomed,
    dress,
    hand,
    onTaken: ignore,
    onFailed: () => setProblem(NOT_WRITTEN),
  })

  const { open, strokesNow } = writing
  const marks = useRef({ open, strokesNow })
  useLayoutEffect(() => {
    const element = sheet.current
    if (!element) return
    const measure = () => {
      setSize({ width: element.clientWidth, height: element.clientHeight })
      setLaidFor(marks.current.strokesNow())
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    Promise.all([loadBook(piece.book), marks.current.open()]).then(
      ([stored, strokes]) => {
        if (!stored) return location.replace('#/')
        setLaidFor(strokes)
        setBook(stored)
      },
      () => setProblem(NOT_READ),
    )
  }, [piece.book])

  // What another device changed is shown as it comes.
  const refresh = useEffectEvent(async () => {
    const [stored, storedBook] = await Promise.all([
      loadPiece(id),
      loadBook(piece.book),
      writing.refresh(),
    ])
    if (stored) setPiece((now) => asBefore(now, stored.piece))
    if (storedBook) setBook((now) => now && asBefore(now, storedBook))
  })
  useEffect(
    () => onSynced(() => void refresh().catch(() => setProblem(NOT_READ))),
    [],
  )
  const coming = useComing(id, book, inSight)

  useHelpKeys()

  const toggleWriting = () => writing.writeByHand(!writing.isByHand)

  // Two fingers tapped on the pages undo what was written and three redo it,
  // and say so over the pages for a moment.
  const [tapSaid, setTapSaid] = useState<string>()
  useEffect(() => {
    if (!tapSaid) return
    const over = setTimeout(() => setTapSaid(undefined), SAID_FOR)
    return () => clearTimeout(over)
  }, [tapSaid])
  useFingerTaps('.pages', {
    onUndo: () => setTapSaid(UNDO_SAID[writing.undo()]),
    onRedo: () => setTapSaid(REDO_SAID[writing.redo()]),
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { key, target } = event
      if (event.altKey || isTyping(target) || isCovered()) return
      const letter = key.toLowerCase()
      const isUndo = letter === (event.ctrlKey || event.metaKey ? 'z' : 'u')
      if (isUndo) {
        event.preventDefault()
        if (event.shiftKey) writing.redo()
        else writing.undo()
        return
      }
      if (event.ctrlKey || event.metaKey) return
      const isOnButton =
        target instanceof Element && target.closest('button, a') !== null
      const direction = key === ' ' && isOnButton ? undefined : TURNS[key]
      if (direction) {
        event.preventDefault()
        if (event.shiftKey && key.startsWith('Page')) {
          openNeighbour(list, direction)
        } else readOn(direction)
      } else if (letter === 'r') setFullScreen(!isFull)
      else if (letter === 'w') toggleWriting()
      else if (key === 'Escape') {
        if (writing.isByHand) writing.writeByHand(false)
        else if (isFull) setFullScreen(false)
        else if (back) goBackTo(back.to)
      } else if (letter === 'o') setAsked(true)
    }
    const onKeyUp = () => setAsked(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onKeyUp)
    }
  })

  // Shows pages as they were or cleaned, and keeps it so.
  async function showAsItWas(pages: number[], asItWas: boolean) {
    const changed = await changeBook(piece.book, (stored) => ({
      ...stored,
      pages: framed(
        stored.pages.map((page, index) =>
          pages.includes(index) ? { ...page, asItWas } : page,
        ),
        stored.from,
      ),
    }))
    if (changed) setBook(changed)
  }

  // Cleans a page anew, turned a quarter further to the right.
  async function turnPage(index: number) {
    const page = book?.pages[index]
    if (!book || !page) return
    const turn = addedTurns(page.cleaned?.turn ?? 0, 1)
    const taken = await worker.take(book, page.number, { turn })
    // A picture that was left as it came is still shown so.
    const asItWas = page.asItWas === true || !page.cleaned
    const changed = await keepTurned(book.id, index, { ...taken, asItWas })
    const stored = await loadPiece(id)
    if (changed) setBook(changed)
    if (stored) setPiece(stored.piece)
  }

  function draw(
    shown: Shown,
    key: string,
    more: { isOther?: boolean; sharpness?: number } = {},
  ) {
    if (!book) return undefined
    const { page, box, at } = shown
    const asItWas = page.asItWas === true
    return (
      <PageCanvas
        key={key}
        worker={worker}
        book={book}
        page={page}
        box={box}
        at={at}
        sharpness={(more.sharpness ?? 1) * window.devicePixelRatio}
        asItWas={more.isOther ? !asItWas : asItWas}
        tries={coming.tries}
        onFailed={(why) => {
          if (why instanceof PagesNotHere) {
            coming.onNotHere(page.number, why.message)
          } else
            setProblem(why instanceof PagesFailed ? why.message : NOT_DRAWN)
        }}
      />
    )
  }

  // The pencil's press, and that of the hand beside it, turns no page.
  const { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } =
    writing.handlers
  const pressed = {
    ...handlers,
    onPointerDown(event: React.PointerEvent) {
      if (onPointerDown(event)) ignore()
      else handlers.onPointerDown(event)
    },
    onPointerMove(event: React.PointerEvent) {
      onPointerMove(event)
      if (hand.isHand(event.nativeEvent)) ignore()
      else handlers.onPointerMove(event)
    },
    onPointerUp(event: React.PointerEvent) {
      onPointerUp(event)
      handlers.onPointerUp(event)
    },
    onPointerCancel(event: React.PointerEvent) {
      onPointerCancel(event)
      handlers.onPointerCancel()
    },
  }
  const said = problem ?? refusal ?? coming.whyNot
  return (
    <div
      className="editor"
      data-help="pages"
      data-full-screen={isFull || undefined}
    >
      <PagesBar
        piece={piece}
        back={back}
        list={list}
        isFull={isFull}
        onFull={() => setFullScreen(!isFull)}
        steps={writing.steps}
        hasTools={writing.hasTools}
        isWriting={writing.isByHand}
        onWrite={toggleWriting}
      />
      {said && (
        <p className="problem" role="alert">
          {said}
        </p>
      )}
      <div className="pages-and-tools">
        <div
          className="pages"
          ref={sheet}
          data-zoomed={zoomed ? '' : undefined}
          data-by-hand={writing.isByHand || undefined}
          {...dress}
          {...pressed}
        >
          {near.map((index) => (
            <div
              key={index}
              className="screen"
              role="img"
              aria-label={pagesNamed(screens[index] ?? [])}
              aria-hidden={index !== now}
            >
              {screens[index]?.map((shown) =>
                draw(shown, `${shown.part} ${shown.from}`),
              )}
            </div>
          ))}
          {sight && (
            <div className="screen over" aria-hidden>
              {shownIn(screen, sight).map((shown) =>
                draw(shown, `${now} ${shown.part}`, { sharpness: sight.scale }),
              )}
            </div>
          )}
          {isOther && (
            <div className="screen over" aria-hidden>
              {screen
                .filter(
                  ({ page }) =>
                    page.cleaned &&
                    (!book?.isBrought || hasAsItCame(book, page)),
                )
                .map((shown) =>
                  draw(shown, `${now} ${shown.part}`, { isOther: true }),
                )}
            </div>
          )}
          {writing.layers}
        </div>
        {writing.over}
        {tapSaid && (
          <p className="tap-said" role="status">
            {tapSaid}
          </p>
        )}
        {coming.isComing && (
          <p className="coming" role="status">
            Fetching the page…
          </p>
        )}
      </div>
      {isByTouch && !isFull && !writing.hasTools && (
        <div className="foot">
          <div className="under-score" data-over-page>
            <FootBar label="Pages">
              <FootButton
                icon="left"
                word="Previous"
                says="The page before"
                isDisabled={now === 0 && !list}
                onPress={() => turn(-1)}
              />
              <FootButton
                icon="right"
                word="Next"
                says="The page after"
                isDisabled={now === screens.length - 1 && !list}
                onPress={() => turn(1)}
              />
              <FootButton
                icon="expand"
                word="Full screen"
                onPress={() => setFullScreen(true)}
              />
              <FootButton
                icon="pencil"
                word="Write"
                isMain
                onPress={toggleWriting}
              />
            </FootBar>
          </div>
        </div>
      )}
      <Help Entries={HelpEntries} />
      {book && parts ? (
        <PagesScore
          piece={piece}
          book={book}
          parts={parts}
          inSight={screen}
          isWrittenOn={isWrittenOn(piece, book, writing.strokes)}
          onPiece={setPiece}
          onGo={(part) => goTo(part === 0 ? START : { part, from: 0 })}
          onAsItWas={showAsItWas}
          onTurn={turnPage}
          onRead={props.onImported}
          onClosed={setRefusal}
        />
      ) : (
        <AppSheet />
      )}
    </div>
  )
}

function pagesNamed(screen: Shown[]): string {
  const numbers = [...new Set(screen.map(({ index }) => index + 1))]
  return numbers.length === 1
    ? `Page ${numbers.join('')}`
    : `Pages ${numbers.join(', ')}`
}
