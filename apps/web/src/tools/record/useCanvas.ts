import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { colorsOf, type Colors } from './drawTimeline.ts'

export type Drawing = {
  canvas: RefObject<HTMLCanvasElement | null>
  // Draws it anew before the next frame, however often it is asked.
  redraw: () => void
}

// A canvas that is as sharp as the screen, is drawn anew when its size, the
// page's look, or the system's colours change, and otherwise when it is asked.
export function useCanvas(
  draw: (
    context: CanvasRenderingContext2D,
    colors: Colors,
    size: { width: number; height: number },
  ) => void,
  onSize?: (width: number, height: number) => void,
): Drawing {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef({ draw, onSize })
  useEffect(() => {
    latest.current = { draw, onSize }
  })
  const asked = useRef(() => undefined as void)
  const redraw = useCallback(() => asked.current(), [])

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    let colors: Colors | undefined
    let frame = 0
    const paint = () => {
      frame = 0
      const { width, height } = element.getBoundingClientRect()
      if (width === 0) return
      const sharp = window.devicePixelRatio
      const [across, down] = [width * sharp, height * sharp].map(Math.round)
      if (element.width !== across || element.height !== down) {
        element.width = across ?? 0
        element.height = down ?? 0
        latest.current.onSize?.(width, height)
      }
      context.setTransform(sharp, 0, 0, sharp, 0, 0)
      colors ??= colorsOf(element)
      latest.current.draw(context, colors, { width, height })
    }
    const ask = () => {
      frame ||= requestAnimationFrame(paint)
    }
    const recolor = () => {
      colors = undefined
      ask()
    }
    asked.current = ask
    ask()
    const sized = new ResizeObserver(ask)
    sized.observe(element)
    // The look and the theme are attributes of the page.
    const dressed = new MutationObserver(recolor)
    dressed.observe(document.documentElement, { attributes: true })
    const forced = matchMedia('(forced-colors: active)')
    forced.addEventListener('change', recolor)
    return () => {
      cancelAnimationFrame(frame)
      sized.disconnect()
      dressed.disconnect()
      forced.removeEventListener('change', recolor)
    }
  }, [])

  return { canvas, redraw }
}
