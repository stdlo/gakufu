import { PEAKS_A_SECOND } from '@gakufu/tools'
import { useEffect, useRef, type RefObject } from 'react'
import type { Recording } from './recording.ts'

// The last four seconds of a recording are drawn, a hundredth of a second to a
// pixel of the canvas.
export const PEAKS_SHOWN = 4 * PEAKS_A_SECOND

// A quiet player still sees that something is heard.
const LOUDER = 2

// Draws the wave of what is recorded as it comes.
export function useLiveWave(
  recording: () => Recording | undefined,
  isOn: boolean,
): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(recording)
  useEffect(() => {
    latest.current = recording
  })
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!isOn || !element || !context) return
    let frame = requestAnimationFrame(function draw() {
      const { width, height } = element
      context.clearRect(0, 0, width, height)
      context.fillStyle = getComputedStyle(element).color
      const peaks = latest.current()?.peaks.slice(-width) ?? []
      for (const [index, peak] of peaks.entries()) {
        const high = Math.max(1, Math.min(1, peak * LOUDER) * height)
        const x = width - peaks.length + index
        context.fillRect(x, (height - high) / 2, 1, high)
      }
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [isOn])
  return canvas
}
