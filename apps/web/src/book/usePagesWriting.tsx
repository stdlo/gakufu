import { strokesIn, strokesOn, type PagesPiece, type Part } from '@gakufu/pages'
import { useMemo, useState, type RefObject } from 'react'
import type { useScoreDress } from '../settings.ts'
import { changePiece } from './changeBooks.ts'
import { MarksOver } from './MarksOver.tsx'
import { withRoom, type Shown } from './showPages.ts'
import { useMarks } from './useMarks.ts'
import type { Sight } from './useSight.ts'
import { useTools } from './useTools.ts'
import { useWriting, type Sheet } from './useWriting.ts'
import { WritingTools } from './WritingTools.tsx'

// Writing that starts this far down the screen, or up it, as a share of its
// height, has the tools at the other edge.
const NEAR_AN_EDGE = 0.3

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
  // cleaned.
  isOther: boolean
  // What of it is in sight while it is made larger.
  sight: Sight | undefined
  // How the pages are dressed, light or dark among it.
  dress: ReturnType<typeof useScoreDress>
  onFailed: () => void
}) {
  const { piece, element, size, screens, now, near, isOther, sight } = props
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
            const isTurnedOver = isOther && index === now
            const isAsItWas =
              page.cleaned !== undefined &&
              (page.asItWas === true) !== isTurnedOver
            return { ...shown, key: `${part} ${from}`, isAsItWas }
          }),
        })),
    [screens, near, size, now, isOther],
  )
  const sheets = drawn.find(({ index }) => index === now)?.sheets ?? []
  const inSight = [...new Set(sheets.map(({ page }) => page.number))]

  async function showMarks() {
    const stored = await changePiece(piece.id, { hidesMarks: false })
    if (stored) props.onPiece(stored.piece)
  }

  const writing = useWriting({
    element,
    sheets,
    strokesOn: (page) => strokesOn(marks.writing, page),
    ink: tools.ink,
    isErasing: tools.isErasing,
    isByHand: tools.isByHand,
    isInUse: tools.isOut && !tools.isByHand,
    scale: sight?.scale ?? 1,
    onBegin(isPen, down) {
      setOutside(false)
      tools.hold()
      // What is written is always seen, with what was written before.
      if (piece.hidesMarks) showMarks().catch(props.onFailed)
      // The hand that holds the pencil would write too.
      if (isPen && tools.isByHand) tools.writeByHand(false)
      const share = sight
        ? (down - sight.top) / (sight.bottom - sight.top)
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
          strokes={
            piece.hidesMarks ? [] : strokesOn(marks.writing, sheet.page.number)
          }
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
          edge={edge}
          shade={shade}
          dress={props.dress}
          sight={sight}
          canUndo={done.some(({ page }) => inSight.includes(page))}
          canRedo={undone.some(({ page }) => inSight.includes(page))}
          clears={cleared && `page ${cleared.index + 1}`}
          onUndo={() => marks.undo(inSight)}
          onRedo={() => marks.redo(inSight)}
          onClear={() => {
            if (!cleared) return
            const { number: page, gone } = cleared
            marks.add({ page, come: [], gone })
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
    undo: () => marks.undo(inSight),
    redo: () => marks.redo(inSight),
    // The page is turned.
    putAway() {
      setOutside(false)
      tools.putAway()
    },
    open: marks.open,
    strokesNow: marks.strokesNow,
    strokes: marks.writing.strokes,
  }
}
