import { useEffect, useRef } from 'react'
import { drawOverview, drawTimeline } from './drawTimeline.ts'
import { useCanvas } from './useCanvas.ts'
import {
  useTimelineHand,
  type HandProps,
  type Held,
} from './useTimelineHand.ts'

type Shown = {
  peaks: Float32Array
  // Where the line is now, in seconds.
  line: () => number
  isPlaying: boolean
}

// Turns the view on when the line that plays has left it, and draws it at each
// frame.
function useFollowing(
  { view, line, isPlaying }: Pick<HandProps, 'view'> & Shown,
  redraw: () => void,
): void {
  useEffect(() => {
    if (!isPlaying) return
    let frame = requestAnimationFrame(function follow() {
      const now = line()
      if (now > view.time(view.width) || now < view.from) view.showFrom(now)
      redraw()
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [view, line, isPlaying, redraw])
}

// A take as its wave with the notes over it, each a bar at its pitch, as long
// as it lasts.
export function Timeline(props: HandProps & Shown & { label: string }) {
  const { view, notes, selected, beats, peaks, line, label } = props
  const held = useRef<Held>({})
  const { canvas, redraw } = useCanvas(
    (context, colors) => {
      const now = held.current
      drawTimeline(context, {
        view,
        colors,
        peaks,
        notes: now.notes ?? notes,
        selected: now.selected ?? selected,
        beats: beats && { ...beats, map: now.map ?? beats.map },
        line: now.line ?? line(),
        box: now.box,
        isMoving: now.notes !== undefined,
      })
    },
    (width, height) => view.fit(width, height),
  )
  useTimelineHand(canvas, held, props, redraw)
  // Whatever is given anew is drawn.
  useEffect(redraw)
  useEffect(() => view.onChange(redraw), [view, redraw])
  useFollowing(props, redraw)

  return (
    <canvas className="timeline" ref={canvas} role="img" aria-label={label} />
  )
}

// The whole take in a strip, which moves the time line to where it is pressed.
export function Overview(props: Pick<HandProps, 'view' | 'notes'> & Shown) {
  const { view, notes, peaks, line, isPlaying } = props
  const { canvas, redraw } = useCanvas((context, colors, { width, height }) =>
    drawOverview(
      context,
      { view, colors, peaks, notes, line: line() },
      width,
      height,
    ),
  )
  useEffect(redraw)
  useEffect(() => view.onChange(redraw), [view, redraw])
  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(redraw, 100)
    return () => clearInterval(timer)
  }, [isPlaying, redraw])

  function moveTo(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.buttons === 0) return
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const middle = ((event.clientX - left) / width) * view.seconds
    view.showFrom(middle - view.width / view.perSecond / 2)
  }

  return (
    <canvas
      className="overview"
      ref={canvas}
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        moveTo(event)
      }}
      onPointerMove={moveTo}
    />
  )
}
