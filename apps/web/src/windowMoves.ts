import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import type { Desk, Side } from './desk.ts'
import { keepFocus } from './keepFocus.ts'
import {
  edgeAt,
  fitIn,
  movedBy,
  resized,
  type Box,
  type Edge,
  type Size,
} from './windowBox.ts'
import {
  dockWindow,
  getPlace,
  keepWindow,
  LEAST,
  PLACES,
  putWindow,
  type Place,
  type WindowName,
} from './windowPlace.ts'
import type { At } from './windowItems.ts'

// How far a press on the title goes before it is a drag.
const WOBBLE = 5
// How far an arrow key moves or resizes the window.
const STEP = 16

const ALL_EDGES: Edge[] = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw']
// Docked at a side, the edge that is next to the score.
const INNER_EDGE = { left: 'e', right: 'w' } as const

const ARROWS: Partial<Record<string, { x: number; y: number }>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

// The arrow that takes a window off the edge it is docked at.
const AWAY: Record<Side, string> = {
  left: 'ArrowRight',
  right: 'ArrowLeft',
  bottom: 'ArrowUp',
}

function spotOf({ left, top }: Box): Place['spot'] {
  return { left, top }
}

function sizeOf(room: HTMLElement | null): Size {
  return { width: room?.clientWidth ?? 0, height: room?.clientHeight ?? 0 }
}

function between(least: number, value: number, most: number): number {
  return Math.max(least, Math.min(value, most))
}

type Drag = {
  // Where the pointer came down on the page, and in the window.
  x: number
  y: number
  inX: number
  inY: number
  before: Place
  hasMoved: boolean
}

// A resize under way: the window as it was, and as it is now. Of one that is
// docked only the width and the height count.
type Resize = { from: Box; to: Box }

// How a window is moved and resized: what its title, its edges, its menu, and
// the keyboard do. A drag to an edge of the screen docks it there, and one off
// that has it float. Escape takes a drag back.
export function useWindowMoves(props: {
  name: WindowName
  box: RefObject<HTMLElement | null>
  room: RefObject<HTMLElement | null>
  // Where it was put while it floats, and where it stands to be clear of what
  // is worked on and of what is open over the score.
  home: Box | undefined
  clear: Box | undefined
  // How high it is once it has room for all of its height.
  wholeHeight: number
  // Where it stands, which a side that is full may have changed, and what else
  // stands there.
  at: At
  desk: Desk
}) {
  const { name, box, room, home, clear, wholeHeight, at, desk } = props
  const least = LEAST[name]
  const drag = useRef<Drag>(undefined)
  const [isMoving, setMoving] = useState(false)
  // The edge it would dock at if it were let go now.
  const [edge, setEdge] = useState<Side>()
  const [resize, setResize] = useState<Resize>()
  const sizing = useRef<{ from: Box; x: number; y: number }>(undefined)
  const isUnder = desk.under.includes(name)
  // Where it floats. In a hand it is where that has it.
  const held = isMoving ? home : (resize?.to ?? clear)
  const shown = at === 'float' ? held : undefined

  function end() {
    drag.current = undefined
    sizing.current = undefined
    setMoving(false)
    setEdge(undefined)
    setResize(undefined)
  }

  function takeBack() {
    if (drag.current) putWindow(name, drag.current.before)
    end()
  }

  const onEscape = useEffectEvent(takeBack)
  const isResizing = resize !== undefined
  const isBusy = isMoving || isResizing
  useEffect(() => {
    if (!isBusy) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onEscape()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () =>
      window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isBusy])

  // An edge, where this window can dock at it.
  function edgeWhereOffered(near: Side | undefined): Side | undefined {
    return near && PLACES[name].includes(near) ? near : undefined
  }

  // Has it float under the pointer, held where it was taken hold of.
  function follow({ clientX, clientY }: PointerEvent, from: Drag) {
    const work = box.current?.parentElement?.getBoundingClientRect()
    // The room is where the score then is, once the window has left its dock.
    flushSync(() => putWindow(name, { at: 'float' }))
    const corner = room.current?.getBoundingClientRect()
    if (!work || !corner) return
    const width = box.current?.offsetWidth ?? 0
    putWindow(name, {
      spot: {
        left: clientX - corner.left - Math.min(from.inX, width / 2),
        top: clientY - corner.top - from.inY,
      },
    })
    const near = { x: clientX - work.left, y: clientY - work.top }
    setEdge(edgeWhereOffered(edgeAt(work, near)))
  }

  const title = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const { target, currentTarget, clientX: x, clientY: y } = event
      const isOnControl =
        target instanceof Element && target.closest('button, select')
      const frame = box.current?.getBoundingClientRect()
      if (isOnControl || event.button !== 0 || !frame) return
      keepFocus(event)
      currentTarget.setPointerCapture(event.pointerId)
      drag.current = {
        x,
        y,
        inX: x - frame.left,
        inY: y - frame.top,
        before: getPlace(name),
        hasMoved: false,
      }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const from = drag.current
      if (!from) return
      const { clientX, clientY } = event
      if (!from.hasMoved) {
        if (Math.hypot(clientX - from.x, clientY - from.y) < WOBBLE) return
        from.hasMoved = true
        setMoving(true)
      }
      follow(event, from)
    },
    onPointerUp() {
      const from = drag.current
      if (from?.hasMoved) {
        if (edge) {
          putWindow(name, { spot: from.before.spot })
          dockWindow(name, edge)
        } else if (shown) putWindow(name, { spot: spotOf(shown) })
        keepWindow(name)
      }
      end()
    },
    onPointerCancel: takeBack,
  }

  // What the menu on the title does: it docks it at an edge, or has it float
  // where it last floated.
  function putAt(to: At) {
    if (to === 'float') putWindow(name, { at: to })
    else dockWindow(name, to)
    keepWindow(name)
  }

  // What it is resized from: beside the score the edge next to it, under
  // something else the edge next to that, and at the bottom its top.
  function edges(): Edge[] {
    if (at === 'float') return ALL_EDGES
    if (at === 'bottom') return ['n']
    return [
      ...(isUnder ? (['n'] as const) : []),
      ...(desk.most.width ? [INNER_EDGE[at]] : []),
    ]
  }

  function resizedBy(from: Box, by: Edge, x: number, y: number): Box {
    if (at === 'float') {
      return resized(sizeOf(room.current), from, by, { x, y }, least)
    }
    const { width, height } = desk.most
    const wider = at === 'left' ? x : -x
    return {
      ...from,
      width:
        by === 'n' || !width
          ? from.width
          : between(least.width, from.width + wider, width),
      height:
        by === 'n'
          ? between(least.height, from.height - y, height)
          : from.height,
    }
  }

  // Puts it at the size it was made. An edge at its side leaves the height it
  // had, which where the room is low is more than is shown.
  function giveSize({ from, to }: Resize) {
    const { width, height } = to
    if (at === 'float') {
      const isSame = height === from.height
      putWindow(name, {
        spot: spotOf(to),
        size: { width, height: isSame ? wholeHeight : height },
      })
    } else {
      putWindow(name, {
        ...(width !== from.width && { sideWidth: width }),
        ...(height !== from.height &&
          (at === 'bottom' ? { footHeight: height } : { underHeight: height })),
      })
    }
    keepWindow(name)
  }

  // Has it fit what is in it again.
  function fit() {
    if (at === 'float') putWindow(name, { size: undefined })
    else if (at === 'bottom') putWindow(name, { footHeight: undefined })
    else putWindow(name, { underHeight: undefined, sideWidth: undefined })
    keepWindow(name)
  }

  function boxNow(): Box | undefined {
    if (shown) return shown
    const frame = box.current?.getBoundingClientRect()
    return (
      frame && { left: 0, top: 0, width: frame.width, height: frame.height }
    )
  }

  const resizes = (by: Edge) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const from = boxNow()
      if (event.button !== 0 || !from) return
      keepFocus(event)
      event.currentTarget.setPointerCapture(event.pointerId)
      sizing.current = { from, x: event.clientX, y: event.clientY }
    },
    onPointerMove({ clientX, clientY }: PointerEvent<HTMLElement>) {
      if (!sizing.current) return
      const { from, x, y } = sizing.current
      if (!resize && clientX === x && clientY === y) return
      setResize({ from, to: resizedBy(from, by, clientX - x, clientY - y) })
    },
    onPointerUp() {
      if (resize) giveSize(resize)
      end()
    },
    onPointerCancel: end,
    onDoubleClick: fit,
  })

  // The arrows move it. One more at an edge docks it there, and the arrow away
  // from the edge has it float. With Shift they resize it.
  const keys = {
    title: 'Move (←↑↓→), Shift resizes',
    onKeyDown(event: KeyboardEvent) {
      const arrow = ARROWS[event.key]
      const from = boxNow()
      if (!arrow || !from || event.ctrlKey || event.altKey || event.metaKey) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const x = arrow.x * STEP
      const y = arrow.y * STEP
      if (event.shiftKey) {
        if (at === 'float') {
          const width = Math.max(least.width, from.width + x)
          const height = Math.max(least.height, from.height + y)
          const larger = { ...from, width, height }
          giveSize({ from, to: fitIn(sizeOf(room.current), larger) })
          return
        }
        const by = y !== 0 || at === 'bottom' ? 'n' : INNER_EDGE[at]
        if (edges().includes(by)) {
          giveSize({ from, to: resizedBy(from, by, x, y) })
        }
        return
      }
      if (shown) {
        const next = movedBy(sizeOf(room.current), shown, { x, y })
        if (typeof next === 'string') {
          if (edgeWhereOffered(next)) dockWindow(name, next)
        } else putWindow(name, { spot: spotOf(next) })
      } else if (at !== 'float' && event.key === AWAY[at]) {
        // It stays at that edge of its room, and goes on from there.
        const { width, height } = sizeOf(room.current)
        const left = at === 'left' ? 0 : width
        const top = at === 'bottom' ? height : 0
        putWindow(name, { at: 'float', spot: { left, top } })
      }
      keepWindow(name)
    },
  }

  return {
    shown,
    isMoving,
    edge,
    resize,
    title,
    keys,
    edges: edges(),
    resizes,
    putAt,
    fit,
  }
}
