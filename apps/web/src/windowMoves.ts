import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import type { Side } from './desk.ts'
import { keepFocus } from './keepFocus.ts'
import {
  edgeAt,
  LEAST_WIDTH,
  movedBy,
  resized,
  type Box,
  type Edge,
  type Size,
} from './windowBox.ts'
import { getPlace, keepWindow, putWindow, type Place } from './windowPlace.ts'

// How far a press on the title goes before it is a drag.
const WOBBLE = 5
// How far an arrow key moves or resizes the window.
const STEP = 16

const ALL_EDGES: Edge[] = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw']
// Docked at a side it is resized from the edge that is next to the score. At
// the bottom it is as wide as the screen.
const EDGES: Record<Place['at'], Edge[]> = {
  float: ALL_EDGES,
  left: ['e'],
  right: ['w'],
  bottom: [],
}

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

type Drag = {
  // Where the pointer came down on the page, and in the window.
  x: number
  y: number
  inX: number
  inY: number
  before: Place
  hasMoved: boolean
}

// How a window is moved and resized: what its title, its edges, and the
// keyboard do. A drag to an edge of the screen docks it there, and one off that
// has it float. Escape takes a drag back.
export function useWindowMoves(props: {
  box: RefObject<HTMLElement | null>
  room: RefObject<HTMLElement | null>
  // Where it floats, while it does.
  shown: Box | undefined
  at: Place['at']
  // How high it is with nothing in it left to scroll to.
  whole: number
  // Hears the height that it is made by hand, or nothing for all of its own.
  onLower: (height?: number) => void
}) {
  const { box, room, shown, at, whole, onLower } = props
  const drag = useRef<Drag>(undefined)
  const [isMoving, setMoving] = useState(false)
  // The edge it would dock at if it were let go now.
  const [edge, setEdge] = useState<Side>()

  function end() {
    drag.current = undefined
    setMoving(false)
    setEdge(undefined)
  }

  function takeBack() {
    if (drag.current) putWindow(drag.current.before)
    end()
  }

  useEffect(() => {
    if (!isMoving) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      takeBack()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () =>
      window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isMoving])

  // Has it float under the pointer, held where it was taken hold of.
  function follow({ clientX, clientY }: PointerEvent, from: Drag) {
    const desk = box.current?.parentElement?.getBoundingClientRect()
    // The room is where the score then is, once the window has left its dock.
    flushSync(() => putWindow({ at: 'float' }))
    const corner = room.current?.getBoundingClientRect()
    if (!desk || !corner) return
    const width = box.current?.offsetWidth ?? 0
    putWindow({
      spot: {
        left: clientX - corner.left - Math.min(from.inX, width / 2),
        top: clientY - corner.top - from.inY,
      },
    })
    setEdge(edgeAt(desk, { x: clientX - desk.left, y: clientY - desk.top }))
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
        before: getPlace(),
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
        if (edge) putWindow({ at: edge, spot: from.before.spot })
        else if (shown) putWindow({ spot: spotOf(shown) })
        keepWindow()
      }
      end()
    },
    onPointerCancel: takeBack,
  }

  function resizeBy(from: Box, by: Edge, x: number, y: number) {
    if (at === 'left' || at === 'right') {
      const wider = at === 'left' ? x : -x
      putWindow({ sideWidth: Math.max(LEAST_WIDTH, from.width + wider) })
    } else if (at === 'float') {
      const { left, top, width, height } = resized(
        sizeOf(room.current),
        from,
        by,
        { x, y },
        whole,
      )
      putWindow({ spot: { left, top }, width })
      onLower(height < whole ? height : undefined)
    }
  }

  function sizeNow(): Box | undefined {
    if (shown) return shown
    const width = box.current?.offsetWidth
    return width === undefined
      ? undefined
      : { left: 0, top: 0, width, height: 0 }
  }

  const sizing = useRef<{ from: Box; x: number; y: number }>(undefined)
  const resizes = (by: Edge) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const from = sizeNow()
      if (event.button !== 0 || !from) return
      keepFocus(event)
      event.currentTarget.setPointerCapture(event.pointerId)
      sizing.current = { from, x: event.clientX, y: event.clientY }
    },
    onPointerMove({ clientX, clientY }: PointerEvent<HTMLElement>) {
      if (!sizing.current) return
      const { from, x, y } = sizing.current
      resizeBy(from, by, clientX - x, clientY - y)
    },
    onPointerUp() {
      sizing.current = undefined
      keepWindow()
    },
    onPointerCancel() {
      sizing.current = undefined
    },
  })

  // The arrows move it. One more at an edge docks it there, and the arrow away
  // from the edge has it float. With Shift they resize it.
  const keys = {
    title: 'Move (←↑↓→)',
    onKeyDown(event: KeyboardEvent) {
      const arrow = ARROWS[event.key]
      const from = sizeNow()
      if (!arrow || !from || event.ctrlKey || event.altKey || event.metaKey) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const { x, y } = arrow
      if (event.shiftKey) {
        resizeBy(from, 'se', x * STEP, y * STEP)
      } else if (shown) {
        const by = { x: x * STEP, y: y * STEP }
        const next = movedBy(sizeOf(room.current), shown, by)
        putWindow(
          typeof next === 'string' ? { at: next } : { spot: spotOf(next) },
        )
      } else if (at !== 'float' && event.key === AWAY[at]) {
        // It stays at that edge of its room, and goes on from there.
        const { width, height } = sizeOf(room.current)
        const left = at === 'left' ? 0 : width
        const top = at === 'bottom' ? height : 0
        putWindow({ at: 'float', spot: { left, top } })
      }
      keepWindow()
    },
  }

  return { isMoving, edge, title, keys, edges: EDGES[at], resizes }
}
