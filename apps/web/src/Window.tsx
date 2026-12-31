import type { Instrument } from '@gakufu/core'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import { NOTHING, useClearOfWork } from './clearOfWork.ts'
import type { Desk, Side } from './desk.ts'
import type { HelpEntry } from './helpOn.ts'
import { useHeldHeight } from './heldHeight.ts'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import {
  clearOf,
  fitIn,
  usualSpot,
  type Box,
  type Covered,
  type Size,
} from './windowBox.ts'
import { WindowFits } from './windowFits.ts'
import { WindowMenu, type WindowSetting } from './WindowMenu.tsx'
import { useWindowMoves } from './windowMoves.ts'
import {
  useDocked,
  usePlace,
  useWindowSize,
  usualFloatWidth,
  usualFootHeight,
} from './windowPlace.ts'
import { shapeOf, type Shape } from './windowShape.ts'
import './window.css'

// How low a window that fits what is in it is made for a line of music to fit
// beside it: the drawings are then smaller, and still easy to read.
const LEAST_OF_FITTING = 0.75

const PLACES = ['left', 'bottom', 'right', 'float'] as const

// What the window has to fit: the room it floats in, how high the score's
// place is with the foot that a bar may lie over, how high the window is with
// every drawing in it at its usual size, and what is open over the score.
type Measured = {
  room: Size
  stageHeight: number
  height: number
  others: Box[]
}

function isSame(a: Measured | undefined, b: Measured): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// What is open over the score. It stands beside a window that floats where there
// is room for that, and else the window goes out of its way until it closes.
function openPopovers(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.popover:popover-open')]
}

// How much higher or lower the drawings in a window are than at their usual
// size, which their style names as what they start from.
function drawnLower(box: HTMLElement): number {
  return [...box.querySelectorAll('.drawing')].reduce((lower, drawing) => {
    const usual = Number.parseFloat(getComputedStyle(drawing).flexBasis)
    return Number.isNaN(usual)
      ? lower
      : lower + usual - drawing.getBoundingClientRect().height
  }, 0)
}

function measure(room: HTMLElement, box: HTMLElement): Measured {
  const from = room.getBoundingClientRect()
  const body = box.querySelector('.window-body')
  const unseen = body ? body.scrollHeight - body.clientHeight : 0
  return {
    room: { width: room.clientWidth, height: room.clientHeight },
    stageHeight: room.parentElement?.clientHeight ?? room.clientHeight,
    // Rounded up, so that this height set as its greatest cuts nothing off.
    height: Math.ceil(
      box.getBoundingClientRect().height + unseen + drawnLower(box),
    ),
    others: openPopovers().map((other) => {
      const { left, top, width, height } = other.getBoundingClientRect()
      return { left: left - from.left, top: top - from.top, width, height }
    }),
  }
}

// Measures again whenever any of it has another size, or something else opens
// or closes, or it shows something else, and before that is on the screen.
function useMeasured(
  room: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
  shows: string,
): Measured | undefined {
  const [measured, setMeasured] = useState<Measured>()
  useLayoutEffect(() => {
    const inRoom = room.current
    const ofBox = box.current
    if (!inRoom || !ofBox) return
    // While an edge is dragged only the pointer says how large it is.
    const look = () => {
      if (ofBox.dataset.resizing !== undefined) return
      const now = measure(inRoom, ofBox)
      setMeasured((before) => {
        // How high it is made narrower for a while says nothing of its own.
        const isNarrower = ofBox.dataset.narrower !== undefined
        const height = (isNarrower && before?.height) || now.height
        const next = { ...now, height }
        return before && isSame(before, next) ? before : next
      })
    }
    look()
    const observer = new ResizeObserver(() => flushSync(look))
    observer.observe(inRoom)
    observer.observe(ofBox)
    // What is in it can grow with nothing left for the window to grow into.
    for (const part of ofBox.querySelectorAll('.window-body > *')) {
      observer.observe(part)
    }
    // A popover says that it opened or closed to itself alone.
    const onToggle = () => {
      for (const other of openPopovers()) observer.observe(other)
      look()
    }
    document.addEventListener('toggle', onToggle, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('toggle', onToggle, true)
    }
  }, [room, box, shows])
  return measured
}

// A small window that is docked at an edge of the screen, where it has a place
// of its own, or floats over the score. It fits what is in it, up to the room
// there is, until it is made another size by hand, and what is in it then fills
// that. It is moved by its title and resized from its edges, by a pointer or by
// the arrow keys on the title, and put anywhere by the menu there.
export function Window(props: {
  title: string
  // The name on the page of the menu on its title.
  menu: string
  about: HelpEntry
  // The part of the score's place that it floats in.
  room: RefObject<HTMLElement | null>
  // Whether it can be moved and resized at all.
  isMovable: boolean
  // How everything on the screen stands, with this window where it is, and as
  // it would with this docked at an edge.
  desk: Desk
  deskWith: (side: Side) => Desk
  // What is chosen about what it shows, in the menu on its title.
  settings: WindowSetting[]
  // The instruments that it has a drawing for, in order.
  drawn: Instrument[]
  // Names what it shows. While that is the same it holds the height of the
  // highest it has been, where it is as high as what is in it.
  shows: string
  // Hears how much of the page's height it lies over.
  onCovers: (covered: Covered) => void
  onClose: () => void
  children: ReactNode
}) {
  const { title, room, isMovable, desk, shows, onCovers } = props
  const box = useRef<HTMLElement>(null)
  const { at: asked } = useDocked()
  const at = asked === 'float' ? 'float' : (desk.at.fingering ?? asked)
  const place = usePlace()
  const screen = useWindowSize()
  const measured = useMeasured(room, box, shows)
  const held = useHeldHeight(isMovable ? undefined : shows)
  const inRoom = measured?.room
  const wholeHeight = place.size?.height ?? measured?.height ?? 0

  const width =
    place.size?.width ??
    usualFloatWidth(inRoom ?? { width: screen.width, height: screen.height })
  const home =
    asked === 'float' && inRoom
      ? fitIn(inRoom, {
          ...(place.spot ?? usualSpot(inRoom, width)),
          width,
          height: wholeHeight,
        })
      : undefined
  const { stands, covers } = useClearOfWork({
    room,
    size: inRoom,
    pageHeight: measured?.stageHeight ?? 0,
    home,
    leastHeight: (home?.height ?? 0) * (place.size ? 1 : LEAST_OF_FITTING),
  })
  const clear =
    inRoom &&
    stands &&
    measured.others.reduce((now, other) => clearOf(inRoom, now, other), stands)
  const moves = useWindowMoves({
    box,
    room,
    home,
    clear,
    wholeHeight,
    at,
    desk,
  })
  const { resize, shown, isMoving } = moves

  const { top, bottom } = isMoving ? NOTHING : covers
  useEffect(() => onCovers({ top, bottom }), [onCovers, top, bottom])
  useEffect(() => () => onCovers(NOTHING), [onCovers])

  // How high it is docked with a height of its own.
  const isUnder = desk.under.includes('fingering')
  const usualFoot = usualFootHeight(screen.height)
  const byHand = isUnder ? place.underHeight : place.footHeight
  const ownHeight = byHand && Math.min(byHand, desk.most.height)
  const footHeight = ownHeight ?? usualFoot
  const dockedHeight = at === 'bottom' ? footHeight : ownHeight

  // It fits what is in it with the hands one under another, and at a size of
  // its own it has them as they are the largest.
  const [shape, setShape] = useState<Shape>('tall')
  const isSized = place.size !== undefined || resize !== undefined
  const size =
    at === 'float'
      ? isSized && shown
      : at === 'bottom' && {
          width: screen.width,
          height: resize?.to.height ?? footHeight,
        }
  const suited = size ? shapeOf(size, props.drawn, shape) : 'tall'
  if (suited !== shape) setShape(suited)

  const isResizing = resize !== undefined
  const fits = useMemo(
    () => ({ isFilled: isMovable, isResizing }),
    [isMovable, isResizing],
  )

  // While an edge is dragged a docked window lies over what is beside it, whose
  // place is another once the edge is let go: a long score is laid out anew
  // then, and not at each step.
  function styleDocked(): CSSProperties | undefined {
    if (!isMovable) return undefined
    if (!resize) return { height: dockedHeight }
    const { from, to } = resize
    const isHigher = to.height !== from.height || at === 'bottom'
    return isHigher
      ? { height: to.height, marginTop: from.height - to.height }
      : {
          height: dockedHeight,
          width: to.width,
          [at === 'left' ? 'marginRight' : 'marginLeft']: from.width - to.width,
        }
  }

  function styleFloating(): CSSProperties {
    // Until it is measured it is drawn where it is not seen.
    if (!shown) return { width, visibility: 'hidden' }
    const { left, top, width: wide, height } = shown
    return {
      left,
      top,
      width: wide,
      ...(isSized ? { height } : { maxHeight: height }),
    }
  }

  const docksAt = moves.edge && props.deskWith(moves.edge)
  const docksOn = docksAt?.at.fingering
  // Whether it has a size by hand where it stands.
  const isByHand =
    at === 'float'
      ? place.size !== undefined
      : ownHeight !== undefined || (at !== 'bottom' && !!place.sideWidth)
  return (
    <>
      <aside
        className="side window"
        aria-label={title}
        data-help={props.about}
        data-at={at}
        data-under={isUnder || undefined}
        data-shape={isMovable ? shape : undefined}
        data-sized={isSized || (at !== 'float' && ownHeight) ? '' : undefined}
        data-narrower={(shown && shown.width < width) || undefined}
        data-moving={isMoving || undefined}
        data-resizing={isResizing || undefined}
        ref={box}
        style={at === 'float' ? styleFloating() : styleDocked()}
      >
        <header {...(isMovable && moves.title)}>
          <h2 {...(isMovable && { ...moves.keys, tabIndex: 0 })}>
            {isMovable && <Icon name="dots" />}
            {title}
          </h2>
          <WindowMenu
            id={props.menu}
            standing={
              isMovable
                ? {
                    at,
                    offered: PLACES,
                    isFitting: !isByHand,
                    putAt: moves.putAt,
                    fit: moves.fit,
                  }
                : undefined
            }
            settings={props.settings}
          />
          <button
            className="tool hide"
            aria-label="Hide"
            title="Hide"
            onPointerDown={keepFocus}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="window-body">
          <div ref={held}>
            <WindowFits value={fits}>{props.children}</WindowFits>
          </div>
        </div>
        {isMovable &&
          moves.edges.map((edge) => (
            <span
              key={edge}
              className="window-edge"
              data-edge={edge}
              {...moves.resizes(edge)}
            />
          ))}
      </aside>
      {docksAt && docksOn && (
        <div
          className="docks-here"
          data-at={docksOn}
          data-under={docksAt.under.includes('fingering') || undefined}
          style={{
            height:
              docksOn === 'bottom'
                ? (place.footHeight ?? usualFoot)
                : measured?.height,
            width:
              docksOn === 'left' || docksOn === 'right'
                ? docksAt.widths[docksOn]
                : undefined,
          }}
        />
      )}
    </>
  )
}
