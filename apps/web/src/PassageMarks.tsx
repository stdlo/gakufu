import type { ScoreView } from '@gakufu/render'
import { useEffect, useRef, type RefObject } from 'react'
import { isReading } from './modes.ts'
import { changePassage, passagesDrawnTo, type PassageEnd } from './passage.ts'
import { endAcross, type PassageLine } from './passageMarks.ts'
import { getEditor, update } from './store.ts'

type Page = {
  view: RefObject<ScoreView | undefined>
  // What the view is drawn in.
  systems: RefObject<HTMLElement | null>
  // Called with whether an end is being drawn along the music.
  onDrawing: (isDrawing: boolean) => void
}

// Draws an end of the passage to the note, or the barline, that is nearest to
// a place on the page.
function drawEndTo(
  view: ScoreView,
  end: PassageEnd,
  x: number,
  y: number,
): void {
  const hit = view.hit(x, y)
  if (!hit) return
  const editor = getEditor()
  const [nearest] = passagesDrawnTo(editor, hit.measure, end)
    .map((passage) => {
      const across = endAcross(view, editor, passage, end) ?? Infinity
      return { passage, away: Math.abs(across - x) }
    })
    .toSorted((a, b) => a.away - b.away)
  if (!nearest) return
  update((current) => changePassage(current, nearest.passage, end))
}

// An end of the passage, to take hold of and draw along the music, with a
// finger, a pen, or a mouse. The keys grow the selection in its place.
function End(props: Page & { end: PassageEnd; line: PassageLine }) {
  const { end, line, view, systems, onDrawing } = props
  // How far from the middle of its line the end was taken hold of.
  const held = useRef<{ x: number; y: number }>(undefined)
  const across = end === 'start' ? line.left : line.left + line.width
  const middle = line.top + line.height / 2

  function placeOf(event: React.PointerEvent) {
    const root = systems.current?.getBoundingClientRect()
    return root && { x: event.clientX - root.left, y: event.clientY - root.top }
  }

  return (
    <div
      className={`passage-end ${end}`}
      style={{ left: across, top: line.top, height: line.height }}
    >
      <span
        onPointerDown={(event) => {
          // It is no press on the music under it, and leaves the keyboard
          // where it is.
          event.stopPropagation()
          event.preventDefault()
          const at = placeOf(event)
          if (event.button !== 0 || !event.isPrimary || !at) return
          event.currentTarget.setPointerCapture(event.pointerId)
          held.current = { x: at.x - across, y: at.y - middle }
          onDrawing(true)
        }}
        onPointerMove={(event) => {
          event.stopPropagation()
          const at = placeOf(event)
          if (!held.current || !at || !view.current) return
          const { x, y } = held.current
          drawEndTo(view.current, end, at.x - x, at.y - y)
        }}
        onLostPointerCapture={(event) => {
          event.stopPropagation()
          held.current = undefined
          onDrawing(false)
        }}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      />
    </div>
  )
}

// The marks of the passage that repeats: a tint over it on every line it
// stands on, and its two ends. It is brought into sight as it starts, all of
// it where the screen has the room and else its beginning. While reading, the
// page is turned to it instead, by whole lines.
export function PassageMarks(props: Page & { lines: PassageLine[] }) {
  const { lines, ...page } = props
  const { onDrawing } = props
  const tints = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isReading(getEditor())) return
    const drawn = tints.current
    drawn?.lastElementChild?.scrollIntoView({ block: 'nearest' })
    drawn?.firstElementChild?.scrollIntoView({ block: 'nearest' })
  }, [])
  // Repeating may be ended while an end is held.
  useEffect(() => () => onDrawing(false), [onDrawing])
  const first = lines.find(({ hasStart }) => hasStart)
  const last = lines.find(({ hasEnd }) => hasEnd)
  return (
    <>
      <div ref={tints}>
        {lines.map(({ left, top, width, height }) => (
          <div
            key={top}
            className="passage"
            style={{ left, top, width, height }}
          />
        ))}
      </div>
      {first && <End {...page} end="start" line={first} />}
      {last && <End {...page} end="end" line={last} />}
    </>
  )
}
