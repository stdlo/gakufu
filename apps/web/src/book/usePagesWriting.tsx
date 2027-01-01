import {
  strokesIn,
  strokesOn,
  type BookPage,
  type PagesPiece,
  type Part,
  type Stroke,
} from '@gakufu/pages'
import { useMemo, useState, type RefObject } from 'react'
import type { useScoreDress } from '../settings.ts'
import { changePiece } from './changeBooks.ts'
import { MarksOver } from './MarksOver.tsx'
import { withRoom, type Shown } from './showPages.ts'
import type { Hand } from '../useHand.ts'
import { useMarks } from './useMarks.ts'
import type { Sight } from './useSight.ts'
import { useTools } from './useTools.ts'
import { useWriting, type Sheet } from './useWriting.ts'
import { WritingTools } from './WritingTools.tsx'

// Writing that starts this far down the screen, or up it, as a share of its
// height, has the tools at the other edge.
const NEAR_AN_EDGE = 0.3

// Whether a page is shown as it was before it was cleaned, where `isOther` says
// that it is shown the other way than it is kept.
function isShownAsItWas(page: BookPage, isOther: boolean): boolean {
  return page.cleaned !== undefined && (page.asItWas === true) !== isOther
}

// Writing on the pages of an open score: what is written there, over the
// screens that are drawn, and the tools it is done with.
export function usePagesWriting(props: {
  piece: PagesPiece
  // Its parts of the pages, once they are known.
  parts: Part[] | undefined
  onPiece: (piece: PagesPiece) => void
  // The element the pages are on, and its size.
  element: RefObject<HTMLElement | null>
  size: { width: number; height: number }
  screens: Shown[][]
  // Which of the screens is read, and which are drawn.
  now: number
  near: number[]
  // The screen that is read shows its pages the other way, as they were or
  // cleaned: while a key asks for it, and while a finger holds it.
  isAsked: boolean
  isHeld: boolean
  // How many times larger than its own size it is seen.
  scale: number
  // What of the element is in sight where the browser has zoomed the page.
  zoomed: Sight | undefined
  // How the pages are dressed, light or dark among it.
  dress: ReturnType<typeof useScoreDress>
  hand: Hand
  // A press on the tools became a line on the page.
  onTaken: () => void
  onFailed: () => void
}) {
  const { piece, element, size, screens, now, near, zoomed } = props
  const { isAsked, isHeld } = props
  const shade = props.dress['data-dark'] ? 'dark' : 'light'
  const marks = useMarks(piece.book, props.onFailed)
  const tools = useTools()
  const [edge, setEdge] = useState<'top' | 'bottom'>('bottom')
  const [isOutside, setOutside] = useState(false)
  // The page last written on, by its number.
  const [lastOn, setLastOn] = useState<number>()

  const drawn = useMemo(
    () =>
      // In one order, so that a turn moves none of them.
      near
        .toSorted((one, other) => one - other)
        .map((index) => ({
          index,
          sheets: withRoom(screens[index] ?? [], size).map((shown): Sheet => {
            const { page, part, from } = shown
            const isOther = index === now && (isAsked || isHeld)
            const isAsItWas = isShownAsItWas(page, isOther)
            return { ...shown, key: `${part} ${from}`, isAsItWas }
          }),
        })),
    [screens, near, size, now, isAsked, isHeld],
  )
  const sheets = drawn.find(({ index }) => index === now)?.sheets ?? []
  const inSight = [...new Set(sheets.map(({ page }) => page.number))]

  function seenOn(page: number): readonly Stroke[] {
    return piece.hidesMarks ? [] : strokesOn(marks.writing, page)
  }

  async function showMarks() {
    const stored = await changePiece(piece.id, { hidesMarks: false })
    if (stored) props.onPiece(stored.piece)
  }

  // What is hidden is not changed: a first press shows it, and the next does
  // what it is for. Says which of the two it did.
  function onceSeen(change: () => void): 'shown' | 'changed' {
    if (piece.hidesMarks) {
      showMarks().catch(props.onFailed)
      return 'shown'
    }
    change()
    return 'changed'
  }

  const writing = useWriting({
    element,
    // A finger's hold ends as the pencil comes down, and the line is written on
    // the page as it is shown from then on.
    sheets: sheets.map((sheet) => ({
      ...sheet,
      isAsItWas: isShownAsItWas(sheet.page, isAsked),
    })),
    hand: props.hand,
    strokesOn: seenOn,
    ink: tools.ink,
    isErasing: tools.isErasing,
    isByHand: tools.isByHand,
    scale: props.scale,
    onBegin(isPen, down) {
      setOutside(false)
      tools.hold()
      // What is written is always seen, with what was written before.
      if (piece.hidesMarks) showMarks().catch(props.onFailed)
      // The hand that holds the pencil would write too.
      if (isPen && tools.isByHand) tools.writeByHand(false)
      const share = zoomed
        ? (down - zoomed.top) / (zoomed.bottom - zoomed.top)
        : down / size.height
      if (share < NEAR_AN_EDGE) setEdge('bottom')
      else if (share > 1 - NEAR_AN_EDGE) setEdge('top')
    },
    onEnd(step) {
      if (step) {
        marks.add(step)
        setLastOn(step.page)
      }
      tools.takeOut()
    },
    onOutside: () => setOutside(true),
  })

  const { done, undone } = marks.writing
  const canUndo = done.some(({ page }) => inSight.includes(page))
  const canRedo = undone.some(({ page }) => inSight.includes(page))
  const undo = () => (canUndo ? onceSeen(() => marks.undo(inSight)) : 'nothing')
  const redo = () => (canRedo ? onceSeen(() => marks.redo(inSight)) : 'nothing')
  // What “Clear” takes away: what is in this score, and not in another piece of
  // the same page.
  const written = sheets.flatMap(({ index, page, part }) => {
    const own = props.parts?.[part]
    const { number } = page
    const gone = own
      ? strokesIn(own, page, strokesOn(marks.writing, number))
      : []
    return gone.length > 0 ? [{ index, number, gone }] : []
  })
  const cleared = written.find(({ number }) => number === lastOn) ?? written[0]

  const layers = drawn.map(({ index, sheets }) => (
    <div
      key={index}
      className="written"
      data-near={index !== now || undefined}
      aria-hidden
    >
      {sheets.map((sheet) => (
        <MarksOver
          key={sheet.key}
          sheet={sheet}
          strokes={seenOn(sheet.page.number)}
          erased={writing.erased}
          shade={sheet.isAsItWas ? 'light' : shade}
          {...(index === now && {
            writing: { ink: tools.ink, line: writing.lineOf(sheet.key) },
          })}
        />
      ))}
    </div>
  ))

  const over = (
    <>
      {isOutside && (
        <p className="off-the-page" role="status">
          Only on the page.
        </p>
      )}
      {tools.isOut && (
        <WritingTools
          tools={tools}
          hand={props.hand}
          edge={edge}
          shade={shade}
          dress={props.dress}
          zoomed={zoomed}
          canUndo={canUndo}
          canRedo={canRedo}
          clears={cleared && `page ${cleared.index + 1}`}
          onUndo={undo}
          onRedo={redo}
          onClear={() => {
            if (!cleared) return
            const { number: page, gone } = cleared
            onceSeen(() => marks.add({ page, come: [], gone }))
          }}
          onDrawnFrom={(start, now) => {
            props.onTaken()
            writing.handlers.onPointerDown(start)
            writing.handlers.onPointerMove(now)
          }}
        />
      )}
    </>
  )

  return {
    // The layers over the pages, and what stands over those.
    layers,
    over,
    handlers: writing.handlers,
    isByHand: tools.isByHand,
    writeByHand: tools.writeByHand,
    undo,
    redo,
    // The page is turned.
    putAway() {
      setOutside(false)
      tools.putAway()
    },
    open: marks.open,
    refresh: marks.refresh,
    strokesNow: marks.strokesNow,
    strokes: marks.writing.strokes,
  }
}
