import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import type { Desk, Side } from './desk.ts'
import type { HelpEntry } from './helpOn.ts'
import { Icon } from './icons.tsx'
import { isHandheld } from './pointer.ts'
import { keepFocus } from './keepFocus.ts'
import { useHeldHeight } from './heldHeight.ts'
import { useWindowMoves } from './windowMoves.ts'
import {
  clearOf,
  coveredBy,
  fitIn,
  usualSpot,
  type Box,
  type Covered,
  type Size,
} from './windowBox.ts'
import { useDocked, usePlace } from './windowPlace.ts'
import './window.css'

// What the window has to fit: the room it floats in, how high the score's
// place is with the foot that a bar may lie over, how high the window is with
// all that is in it in sight, and what is open over the score.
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

function measure(room: HTMLElement, box: HTMLElement): Measured {
  const from = room.getBoundingClientRect()
  const body = box.querySelector('.window-body')
  const unseen = body ? body.scrollHeight - body.clientHeight : 0
  return {
    room: { width: room.clientWidth, height: room.clientHeight },
    stageHeight: room.parentElement?.clientHeight ?? room.clientHeight,
    // Rounded up, so that this height set as its greatest cuts nothing off.
    height: Math.ceil(box.getBoundingClientRect().height) + unseen,
    others: openPopovers().map((other) => {
      const { left, top, width, height } = other.getBoundingClientRect()
      return { left: left - from.left, top: top - from.top, width, height }
    }),
  }
}

// Measures again whenever any of it has another size, or something else opens
// or closes, and before that is on the screen.
function useMeasured(
  room: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
): Measured | undefined {
  const [measured, setMeasured] = useState<Measured>()
  useLayoutEffect(() => {
    const inRoom = room.current
    const ofBox = box.current
    if (!inRoom || !ofBox) return
    const look = () =>
      setMeasured((before) => {
        const now = measure(inRoom, ofBox)
        return before && isSame(before, now) ? before : now
      })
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
  }, [room, box])
  return measured
}

const NOTHING: Covered = { top: 0, bottom: 0 }

// A small window that is docked at an edge of the screen, where it has a place
// of its own, or floats over the score. It is as large as what is in it, up to
// the room there is, and then what is in it scrolls. It is moved by its title
// and resized from its edges, by a pointer or by the arrow keys on the title.
export function Window(props: {
  title: string
  about: HelpEntry
  // The part of the score's place that it floats in.
  room: RefObject<HTMLElement | null>
  // Whether it can be moved and resized at all.
  isMovable: boolean
  // How everything on the screen stands, with this window where it is, and as
  // it would with this docked at an edge.
  desk: Desk
  deskWith: (side: Side) => Desk
  // What is chosen about what it shows.
  options: ReactNode
  // Names what it shows. While that is the same it holds the height of the
  // highest it has been.
  shows: string
  // Hears how much of the page's height it lies over.
  onCovers: (covered: Covered) => void
  onClose: () => void
  children: ReactNode
}) {
  const { title, room, isMovable, desk, shows, onCovers } = props
  const box = useRef<HTMLElement>(null)
  const { at } = useDocked()
  const place = usePlace()
  const measured = useMeasured(room, box)
  const held = useHeldHeight(shows)
  const isFloating = at === 'float'
  // A height that it was made less by hand holds for what it then showed.
  const [lowered, setLowered] = useState<{ shows: string; height?: number }>()
  const most = lowered?.shows === shows ? lowered.height : undefined

  // Until it is measured it is drawn where it is not seen.
  const width = Math.min(place.width, measured?.room.width ?? place.width)
  const floats = (): Box | undefined => {
    if (!measured) return undefined
    const { height, others } = measured
    const spot = place.spot ?? usualSpot(measured.room, width)
    const whole = Math.min(height, most ?? height)
    return others.reduce(
      (now, other) => clearOf(measured.room, now, other),
      fitIn(measured.room, { ...spot, width, height: whole }),
    )
  }
  const shown = isFloating ? floats() : undefined
  const moves = useWindowMoves({
    box,
    room,
    shown,
    at,
    whole: measured?.height ?? 0,
    onLower: (height) => setLowered({ shows, height }),
  })

  const covered =
    shown && measured && !moves.isMoving
      ? coveredBy(
          { ...measured.room, height: measured.stageHeight },
          shown,
          isHandheld(),
        )
      : NOTHING
  const { top, bottom } = covered
  useEffect(() => onCovers({ top, bottom }), [onCovers, top, bottom])
  useEffect(() => () => onCovers(NOTHING), [onCovers])

  const docksAt = moves.edge && props.deskWith(moves.edge)
  const docksOn = docksAt?.at.fingering
  return (
    <>
      <aside
        className="side window"
        aria-label={title}
        data-help={props.about}
        data-at={isFloating ? 'float' : desk.at.fingering}
        data-under={desk.under.includes('fingering') || undefined}
        data-moving={moves.isMoving || undefined}
        ref={box}
        style={
          isFloating
            ? {
                left: shown?.left,
                top: shown?.top,
                width: shown?.width ?? width,
                maxHeight: shown?.height,
                visibility: shown ? undefined : 'hidden',
              }
            : undefined
        }
      >
        <header {...(isMovable && moves.title)}>
          <h2 {...(isMovable && { ...moves.keys, tabIndex: 0 })}>{title}</h2>
          <div className="window-options">{props.options}</div>
          <button
            className="tool"
            aria-label="Hide"
            title="Hide"
            onPointerDown={keepFocus}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="window-body">
          <div ref={held}>{props.children}</div>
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
            height: measured?.height,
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
