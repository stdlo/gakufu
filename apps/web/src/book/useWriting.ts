import {
  isTouched,
  pathThrough,
  placesOn,
  type Ink,
  type Places,
  type Point,
  type Step,
  type Stroke,
} from '@gakufu/pages'
import { scaleOf } from '@gakufu/render/scale'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Shown } from './showPages.ts'
import type { Hand } from '../useHand.ts'

// Some of a page that can be written on.
export type Sheet = Shown & {
  key: string
  // Shown as it was before it was cleaned.
  isAsItWas: boolean
}

// How thick a line is, as a share of how wide the page is shown: a sharp
// pencil's on a sheet of paper.
const LINE = 1 / 420
// Places nearer to each other than this share of the page's width are one.
const NEAREST = 1 / 5000
// How near the eraser comes to a line to take it away, in CSS pixels.
const ERASER = 10

type Held = {
  pointerId: number
  isPen: boolean
  sheet: Sheet
  places: Places
} & (
  | { does: 'write'; ink: Ink; width: number; points: Point[] }
  // `among` is what was there to be erased when the eraser came down.
  | {
      does: 'erase'
      among: readonly Stroke[]
      last: Point
      gone: Stroke[]
    }
)

// The id of the last line that was written, so that none has the same.
let lastId = 0

// An id for a line that is written now. Its fraction is random, so that lines
// written at one moment on two devices are two.
function newLineId(): number {
  lastId = Math.max(Date.now() + Math.random(), lastId + 1)
  return lastId
}

// The pencil on the pages: it writes or erases as soon as it touches one, and
// so does a finger or the mouse where `isByHand` says so, or the eraser is out
// and it touches a line. A hand that rests beside the pencil does nothing.
export function useWriting(props: {
  // The element the pages are on, and the parts of them on its screen.
  element: RefObject<HTMLElement | null>
  sheets: Sheet[]
  // The hand that holds the pencil.
  hand: Hand
  // The lines on a page that are seen.
  strokesOn: (page: number) => readonly Stroke[]
  ink: Ink
  isErasing: boolean
  isByHand: boolean
  // How many times larger than its own size the page is seen.
  scale: number
  // The pencil or the hand came down to write, how far down the screen.
  onBegin: (isPen: boolean, down: number) => void
  // It was lifted, with what it did, if anything.
  onEnd: (step: Step | undefined) => void
  // It came down where there is no page.
  onOutside: () => void
}) {
  const { element, sheets, hand, scale } = props
  const held = useRef<Held>(undefined)
  const lines = useRef(new Map<string, SVGPathElement>())
  // The lines the eraser has touched, which go for good once it is lifted.
  const [erased, setErased] = useState<ReadonlySet<number>>(new Set())

  // Where on a sheet's page a pointer is, in the pixels of the page.
  function pointOn(sheet: Sheet, event: PointerEvent): Point {
    const { at, box } = sheet
    const by = (box.right - box.left) / at.width
    const pages = element.current
    if (!pages) return { x: box.left, y: box.top }
    const edge = pages.getBoundingClientRect()
    const larger = scaleOf(pages)
    const x = (event.clientX - edge.left + pages.scrollLeft) / larger
    const y = (event.clientY - edge.top + pages.scrollTop) / larger
    return { x: box.left + (x - at.left) * by, y: box.top + (y - at.top) * by }
  }

  function sheetUnder(event: PointerEvent): Sheet | undefined {
    return sheets.find((sheet) => {
      const { x, y } = pointOn(sheet, event)
      const { left, top, right, bottom } = sheet.box
      return x >= left && x < right && y >= top && y < bottom
    })
  }

  function touchedOn(
    strokes: readonly Stroke[],
    { at, box }: Sheet,
    places: Places,
    from: Point,
    to: Point,
  ): Stroke[] {
    const by = (box.right - box.left) / at.width / scale
    const reach = (ERASER * by) / places.width
    const [first, last] = [
      places.taken(from.x, from.y),
      places.taken(to.x, to.y),
    ]
    return strokes.filter((stroke) => isTouched(stroke, first, last, reach))
  }

  function draw(sheet: Sheet, points: Point[]) {
    lines.current.get(sheet.key)?.setAttribute('d', pathThrough(points))
  }

  function eraseTo(now: Held & { does: 'erase' }, to: Point) {
    const known = new Set(now.gone.map(({ id }) => id))
    const { among, sheet, places, last } = now
    const touched = touchedOn(among, sheet, places, last, to).filter(
      ({ id }) => !known.has(id),
    )
    now.last = to
    if (touched.length === 0) return
    now.gone.push(...touched)
    setErased(new Set(now.gone.map(({ id }) => id)))
  }

  // Lets go of what is held and undoes what it showed.
  function drop() {
    const now = held.current
    held.current = undefined
    if (now) draw(now.sheet, [])
    setErased(new Set())
  }

  // Drops what a finger held where it turns out to be no line.
  function giveUp() {
    if (!held.current) return
    drop()
    props.onEnd(undefined)
  }

  function stepOf(now: Held): Step | undefined {
    const { sheet, places } = now
    const { number: page } = sheet.page
    if (now.does === 'erase') {
      const { gone } = now
      return gone.length > 0 ? { page, come: [], gone } : undefined
    }
    const points = now.points.flatMap((point) => {
      const { x, y } = places.taken(point.x, point.y)
      return [x, y]
    })
    const { ink, width } = now
    const come = [{ id: newLineId(), ink, width: width / places.width, points }]
    return { page, come, gone: [] }
  }

  // Ends what is held as it is, and keeps it.
  function finish() {
    const now = held.current
    if (!now) return
    drop()
    props.onEnd(stepOf(now))
  }

  function begin(sheet: Sheet, event: PointerEvent, isErasing: boolean) {
    const { page, isAsItWas } = sheet
    const { frame } = page
    const point = pointOn(sheet, event)
    const isPen = event.pointerType === 'pen'
    const { pointerId } = event
    const places = placesOn(page, isAsItWas)
    const by = { pointerId, isPen, sheet, places }
    element.current?.setPointerCapture(pointerId)
    const edge = element.current?.getBoundingClientRect()
    props.onBegin(isPen, event.clientY - (edge?.top ?? 0))
    if (isErasing) {
      const among = props.strokesOn(page.number)
      const does = 'erase' as const
      const now = { ...by, does, among, last: point, gone: [] }
      held.current = now
      eraseTo(now, point)
      return
    }
    const width = (frame.right - frame.left) * LINE
    const points = [point]
    held.current = { ...by, does: 'write', ink: props.ink, width, points }
    const line = lines.current.get(sheet.key)
    line?.setAttribute('stroke-width', `${width}`)
    draw(sheet, points)
  }

  // Whether what came down was the pencil's, a writing hand's, or that of the
  // hand beside it, and so nothing that turns the page.
  function onPointerDown({ nativeEvent: event }: React.PointerEvent): boolean {
    if (hand.isHand(event)) return true
    const isPen = event.pointerType === 'pen'
    // The pencil came down after the hand that holds it, or a second finger to
    // pinch the page.
    giveUp()
    if (event.button !== 0 || !(isPen || event.isPrimary)) return props.isByHand
    const sheet = sheetUnder(event)
    if (!isPen && !props.isByHand) {
      if (!sheet || !props.isErasing) return false
      const point = pointOn(sheet, event)
      const places = placesOn(sheet.page, sheet.isAsItWas)
      const strokes = props.strokesOn(sheet.page.number)
      const touched = touchedOn(strokes, sheet, places, point, point)
      if (touched.length === 0) return false
    }
    if (sheet) begin(sheet, event, props.isErasing)
    else props.onOutside()
    return true
  }

  function onPointerMove({ nativeEvent: event }: React.PointerEvent) {
    const now = held.current
    if (now?.pointerId !== event.pointerId) return
    // Every place the pencil was at since the last event. A page that is not
    // served over HTTPS, and Safari before 18.2, tell only the last of them.
    const all = event.getCoalescedEvents?.() ?? []
    for (const one of all.length > 0 ? all : [event]) {
      const point = pointOn(now.sheet, one)
      if (now.does === 'erase') {
        eraseTo(now, point)
        continue
      }
      const last = now.points.at(-1) ?? point
      const { width } = now.places
      const far = Math.hypot(point.x - last.x, point.y - last.y)
      if (far > width * NEAREST) now.points.push(point)
    }
    if (now.does !== 'write') return
    // Where the browser expects the pencil next is drawn ahead of the line, so
    // that the line ends under the pencil's tip and not behind it. None of
    // that is kept: the next event tells where the pencil went in truth.
    const ahead = event.getPredictedEvents?.() ?? []
    const expected = ahead.map((one) => pointOn(now.sheet, one))
    draw(now.sheet, [...now.points, ...expected])
  }

  function onPointerUp({ nativeEvent: event }: React.PointerEvent) {
    if (held.current?.pointerId === event.pointerId) finish()
  }

  // The browser took a finger's touch for a pinch, or stopped the pencil's,
  // whose line stays as far as it came.
  function onPointerCancel({ nativeEvent: event }: React.PointerEvent) {
    if (held.current?.pointerId !== event.pointerId) return
    if (held.current.isPen) finish()
    else giveUp()
  }

  // The listener below outlives the drawing it was made in.
  const latest = useRef(finish)
  useEffect(() => {
    latest.current = finish
  })
  // An app that is put away or closed keeps the line that is being written.
  useEffect(() => {
    const keep = () => {
      if (document.visibilityState === 'hidden') latest.current()
    }
    document.addEventListener('visibilitychange', keep)
    return () => {
      document.removeEventListener('visibilitychange', keep)
      latest.current()
    }
  }, [])
  // A page that was made larger would be moved by the pencil as by a finger. Only a touch event can refuse that, and
  // React listens to those in a way that can't. In Safari it also keeps
  // Scribble from taking a short line for the start of a word.
  useEffect(() => {
    const target = element.current
    const refuse = (event: TouchEvent) => {
      if (hand.isPencilAtWork(event.timeStamp)) event.preventDefault()
    }
    for (const kind of ['touchstart', 'touchmove'] as const) {
      target?.addEventListener(kind, refuse, { passive: false })
    }
    return () => {
      target?.removeEventListener('touchstart', refuse)
      target?.removeEventListener('touchmove', refuse)
    }
  }, [element, hand])

  return {
    erased,
    // The element that shows the line being written on a sheet.
    lineOf: (key: string) => (line: SVGPathElement | null) => {
      if (line) lines.current.set(key, line)
      else lines.current.delete(key)
    },
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
  }
}
