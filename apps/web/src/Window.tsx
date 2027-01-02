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
import { useGivingWay, windowsBefore } from './givingWay.ts'
import type { HelpEntry } from './helpEntries.ts'
import { useHeldHeight } from './heldHeight.ts'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { Menu, useMenuAtPointer, type MenuChoice } from './Menu.tsx'
import {
  clearOfAll,
  fitIn,
  usualSpot,
  type Box,
  type Covered,
  type Size,
} from './windowBox.ts'
import { WindowFits } from './windowFits.ts'
import { itemsOf } from './windowItems.ts'
import { useWindowMoves } from './windowMoves.ts'
import { useWindowSize } from './useWindowSize.ts'
import {
  usualFloatHeight,
  usualFloatWidth,
  usualFootHeight,
} from './usualSizes.ts'
import {
  LEAST,
  PLACES,
  useStandsAt,
  usePlace,
  type WindowName,
} from './windowPlace.ts'
import { shapeOf, type Shape } from './windowShape.ts'
import './window.css'

// How low a window that fits what is in it is made for a line of music to fit
// beside it: the drawings are then smaller, and still easy to read.
const LEAST_OF_FITTING = 0.75

// What the window has to fit: the room it floats in, how high the score's
// place is with the foot that a bar may lie over, how high the window is with
// every drawing in it at its usual size, and what it goes out of the way of,
// where there is no room for both side by side: the windows that float and stand
// before it on the page, and what is open over the score until that closes.
type Measured = {
  room: Size
  stageHeight: number
  height: number
  windows: Box[]
  over: Box[]
  // Whether one of those windows is being moved or resized by hand, and may be
  // anywhere for the moment.
  isMoment: boolean
}

function isSame(a: Measured | undefined, b: Measured): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function openOver(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.popover:popover-open')]
}

function floatingBefore(box: HTMLElement): HTMLElement[] {
  return windowsBefore(box).filter(({ dataset }) => dataset.at === 'float')
}

const NONE: Box[] = []

// What hears that a window has opened or closed, anywhere on the page.
const watching = new Set<() => void>()

// Tells every window of it once the page has the one that opened, or has lost
// the one that closed.
function useToldOfOpening(): void {
  useLayoutEffect(() => {
    const tell = () =>
      queueMicrotask(() => {
        for (const look of watching) look()
      })
    tell()
    return tell
  }, [])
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
  const boxIn = (other: HTMLElement) => {
    const { left, top, width, height } = other.getBoundingClientRect()
    return { left: left - from.left, top: top - from.top, width, height }
  }
  const windows = floatingBefore(box)
  return {
    room: { width: room.clientWidth, height: room.clientHeight },
    stageHeight: room.parentElement?.clientHeight ?? room.clientHeight,
    // Rounded up, so that this height set as its greatest cuts nothing off.
    height: Math.ceil(
      box.getBoundingClientRect().height + unseen + drawnLower(box),
    ),
    windows: windows.map(boxIn),
    over: openOver().map(boxIn),
    isMoment: windows.some(
      ({ dataset }) =>
        dataset.moving !== undefined || dataset.resizing !== undefined,
    ),
  }
}

// Measures again whenever any of it has another size, or something else opens,
// closes, or is moved, or it shows something else, and before that is on the
// screen.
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
      for (const other of [...openOver(), ...floatingBefore(ofBox)]) {
        observer.observe(other)
      }
      look()
    }
    document.addEventListener('toggle', onToggle, true)
    // Another window is moved by its style.
    const moves = new MutationObserver(look)
    const follow = () => {
      for (const other of windowsBefore(ofBox)) {
        moves.observe(other, {
          attributeFilter: ['style', 'data-at', 'data-moving', 'data-resizing'],
        })
      }
    }
    follow()
    const onOpened = () => {
      follow()
      look()
    }
    watching.add(onOpened)
    return () => {
      watching.delete(onOpened)
      moves.disconnect()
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
// the arrow keys on the title, and put anywhere that it can stand by the menu
// there.
export function Window(props: {
  name: WindowName
  title: string
  // The name on the page of the button that opens its menu.
  menuId?: string | undefined
  // What is worked with all the time, beside the title.
  tools?: ReactNode
  about: HelpEntry
  // The part of the score's place that it floats in.
  room: RefObject<HTMLElement | null>
  // Whether it can be moved and resized at all.
  isMovable: boolean
  // How everything on the screen stands, with this window where it is, and as
  // it would with this docked at an edge.
  desk: Desk
  deskWith: (side: Side) => Desk
  // What is chosen about what it shows, in the menu on its title. One that is
  // on or off leaves the menu open for the next one.
  settings: MenuChoice[]
  // The instruments that it has a drawing for, in order, where their number and
  // its size decide how it is arranged.
  drawn?: Instrument[]
  // Names what it shows. While that is the same it holds the height of the
  // highest it has been, where it is as high as what is in it.
  shows: string
  // What in it has the keyboard from when it opens, if anything.
  keyboardTo?: RefObject<HTMLElement | null>
  // Hears how much of the page's height it lies over.
  onCovers: (covered: Covered) => void
  onClose: () => void
  children: ReactNode
}) {
  const { name, title, room, isMovable, desk, shows, onCovers } = props
  const box = useRef<HTMLElement>(null)
  const asked = useStandsAt(name)
  const at = asked === 'float' ? 'float' : (desk.at[name] ?? asked)
  const place = usePlace(name)
  const screen = useWindowSize()
  useToldOfOpening()
  const measured = useMeasured(room, box, shows)
  const held = useHeldHeight(isMovable ? undefined : shows)
  const inRoom = measured?.room
  const usualHeight = usualFloatHeight(name)
  const wholeHeight = place.size?.height ?? usualHeight ?? measured?.height ?? 0

  const width = place.size?.width ?? usualFloatWidth(name, inRoom ?? screen)
  const home =
    asked === 'float' && inRoom
      ? fitIn(inRoom, {
          ...(place.spot ?? usualSpot(inRoom, width)),
          width,
          height: wholeHeight,
        })
      : undefined
  const windows = measured?.windows ?? NONE
  const { stands: clear, covers } = useClearOfWork({
    room,
    size: inRoom,
    pageHeight: measured?.stageHeight ?? 0,
    home,
    leastHeight: (home?.height ?? 0) * (place.size ? 1 : LEAST_OF_FITTING),
    windows,
    over: measured?.over ?? NONE,
    least: LEAST[name],
  })
  const hasPlace =
    !home || !inRoom || clearOfAll(inRoom, home, windows, LEAST[name])
  const moves = useWindowMoves({
    name,
    box,
    room,
    home,
    clear,
    wholeHeight,
    at,
    desk,
  })
  const { resize, shown, isMoving } = moves
  useGivingWay({
    box,
    title,
    crowdedBy: hasPlace || measured?.isMoment ? undefined : windows,
    isHandled: isMoving || resize !== undefined,
    onClose: props.onClose,
  })

  // Nothing takes the keyboard before it is seen.
  const { keyboardTo } = props
  const isSeen = shown !== undefined
  useEffect(() => {
    if (isSeen) keyboardTo?.current?.focus({ preventScroll: true })
  }, [isSeen, keyboardTo])

  const { top, bottom } = isMoving ? NOTHING : covers
  useEffect(() => onCovers({ top, bottom }), [onCovers, top, bottom])
  useEffect(() => () => onCovers(NOTHING), [onCovers])

  // How high it is docked with a height of its own.
  const isUnder = desk.under.includes(name)
  const usualFoot = usualFootHeight(name, screen.height)
  const byHand = isUnder ? place.underHeight : place.footHeight
  const ownHeight = byHand && Math.min(byHand, desk.most.height)
  const footHeight = ownHeight ?? usualFoot
  const dockedHeight = at === 'bottom' ? footHeight : ownHeight

  // It fits what is in it with the hands one under another, and at a size of
  // its own it has them as they are the largest.
  const [shape, setShape] = useState<Shape>('tall')
  const isSized =
    place.size !== undefined ||
    usualHeight !== undefined ||
    resize !== undefined
  const size =
    at === 'float'
      ? isSized && shown
      : at === 'bottom' && {
          width: screen.width,
          height: resize?.to.height ?? footHeight,
        }
  const suited =
    size && props.drawn ? shapeOf(size, props.drawn, shape) : 'tall'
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
  const docksOn = docksAt?.at[name]
  // Whether it has a size by hand where it stands.
  const isByHand =
    at === 'float'
      ? place.size !== undefined
      : ownHeight !== undefined || (at !== 'bottom' && !!place.sideWidth)
  const standing = isMovable
    ? itemsOf({
        at,
        offered: PLACES[name],
        isFitting: !isByHand,
        putAt: moves.putAt,
        fit: moves.fit,
      })
    : []
  const settings = props.settings.map((one) => ({
    ...one,
    staysOpen: one.isOn !== undefined,
  }))
  const atPointer = useMenuAtPointer()
  return (
    <>
      <aside
        className="side window"
        data-name={name}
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
        <header
          {...(isMovable && moves.title)}
          onContextMenu={atPointer.onContextMenu}
        >
          <h2 {...(isMovable && { ...moves.keys, tabIndex: 0 })}>
            {isMovable && <Icon name="dots" />}
            <span>{title}</span>
          </h2>
          {props.tools}
          <Menu
            ref={atPointer.menu}
            id={props.menuId}
            isOfWindow
            label="Settings"
            items={[...standing, ...settings]}
          />
          <button
            className="tool hide"
            aria-label="Hide"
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
          data-under={docksAt.under.includes(name) || undefined}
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
