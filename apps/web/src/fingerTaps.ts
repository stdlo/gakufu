// Two fingers tapped on what is worked on undo, and three redo, as in Procreate.
// The fingers may be together or apart. A pinch, a scroll with two fingers, a
// rest, and the hand beside a pencil are none of them a tap, and while
// something is typed the taps are the phone's own, which has three-finger
// gestures for text. Beside what is open over the page they undo nothing under
// it.

import { useEffect, useEffectEvent } from 'react'
import { areOnlyClosing } from './leaving.ts'
import { getSettings } from './settings.ts'
import { HAND_WIDTH, useHand } from './useHand.ts'

// How long a tap lasts at most, in milliseconds, from the first finger down to
// the last one lifted, and how far, in CSS pixels, a finger slips in one.
const TAP_MS = 300
const TAP_SLIP = 12
// A press that the phone makes of two fingers tapped, as a tap with a key held,
// comes no later than this after them, in milliseconds.
const PRESS_FOLLOWS = 500

// The fingers of one touch of the screen: when the first came down, where each
// did, how many there were at most, and whether one of them did something a tap
// does not.
type Fingers = {
  since: number
  from: Map<number, { x: number; y: number }>
  most: number
  isTap: boolean
}

function isTyping(): boolean {
  const on = document.activeElement
  return (
    on instanceof HTMLElement &&
    (on.isContentEditable || on.matches('input, textarea, select'))
  )
}

// Calls `onUndo` at a tap of two fingers and `onRedo` at one of three, where
// every finger is on something that matches `within`.
export function useFingerTaps(
  within: string,
  on: { onUndo: () => void; onRedo: () => void },
): void {
  const hand = useHand()
  const undo = useEffectEvent(on.onUndo)
  const redo = useEffectEvent(on.onRedo)
  useEffect(() => {
    let fingers: Fingers | undefined
    let tapped = -Infinity
    const watching = new AbortController()
    const { signal } = watching

    // What touches the screen while the pencil is at work, or as wide as the
    // side of a hand where a pencil is used, is a hand's.
    function isFinger(touch: Touch, time: number): boolean {
      const isWide = Math.max(touch.radiusX, touch.radiusY) * 2 > HAND_WIDTH
      const isHand =
        hand.isPencilAtWork(time) || (isWide && getSettings().pencil === 'used')
      return (
        !isHand &&
        touch.target instanceof Element &&
        touch.target.closest(within) !== null
      )
    }

    function onStart(event: TouchEvent): void {
      const { touches, changedTouches, timeStamp } = event
      if (touches.length === changedTouches.length || !fingers) {
        fingers = { since: timeStamp, from: new Map(), most: 0, isTap: true }
      }
      for (const touch of changedTouches) {
        fingers.from.set(touch.identifier, {
          x: touch.clientX,
          y: touch.clientY,
        })
        if (!isFinger(touch, timeStamp)) fingers.isTap = false
      }
      fingers.most = Math.max(fingers.most, touches.length)
      if (isTyping() || areOnlyClosing()) fingers.isTap = false
    }

    // The side of a hand comes down bit by bit, and may be narrow at first.
    function onMove({ touches, timeStamp }: TouchEvent): void {
      if (!fingers?.isTap) return
      for (const touch of touches) {
        if (!isFinger(touch, timeStamp)) fingers.isTap = false
        const from = fingers.from.get(touch.identifier)
        const gone =
          from && Math.hypot(touch.clientX - from.x, touch.clientY - from.y)
        if (gone === undefined || gone > TAP_SLIP) fingers.isTap = false
      }
    }

    function onEnd(event: TouchEvent): void {
      if (!fingers || event.touches.length > 0) return
      const { since, most, isTap } = fingers
      fingers = undefined
      const isQuick = event.timeStamp - since <= TAP_MS
      if (!isTap || !isQuick || (most !== 2 && most !== 3)) return
      // The fingers press nothing that lies under them.
      if (event.cancelable) event.preventDefault()
      tapped = event.timeStamp
      if (most === 2) undo()
      else redo()
    }

    function onCancel(): void {
      fingers = undefined
    }

    // Safari makes a press with Command held of two fingers tapped, on what
    // lies between them.
    function onClick(event: MouseEvent): void {
      if (!event.metaKey || event.timeStamp - tapped > PRESS_FOLLOWS) return
      event.preventDefault()
      event.stopPropagation()
    }

    const first = { capture: true, signal }
    document.addEventListener('touchstart', onStart, {
      ...first,
      passive: true,
    })
    document.addEventListener('touchmove', onMove, { ...first, passive: true })
    document.addEventListener('touchend', onEnd, { ...first, passive: false })
    document.addEventListener('touchcancel', onCancel, first)
    document.addEventListener('click', onClick, first)
    return () => watching.abort()
  }, [within, hand])
}
