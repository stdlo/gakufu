import { useEffect, useState } from 'react'
import { chooseSetting, getSettings } from './settings.ts'

// How long after the pencil was lifted a hand may still come down beside it,
// in milliseconds.
const HAND_FOLLOWS = 500
// What touches the screen wider than this, in CSS pixels, is the side of a
// hand. A finger's tip is some 40 to 50.
export const HAND_WIDTH = 70

// Tells a hand from a finger on an open score: what touches it while the pencil
// is on it or was a moment ago, and, where a pencil was ever used on the
// device, whatever is as wide as the side of a hand.
function handBesidePencil() {
  let isPencilDown = false
  let pencilLifted = -Infinity
  // The touches on the screen that are a hand's, by their pointers.
  const hands = new Set<number>()
  // Whether what was lifted last was one of them. A click is what comes next,
  // and does not say in every browser which pointer it is of.
  let wasHandLifted = false

  // Whether the pencil is on the screen, or was a moment before `time`.
  function isPencilAtWork(time: number): boolean {
    return isPencilDown || time - pencilLifted < HAND_FOLLOWS
  }

  function isHand(event: PointerEvent): boolean {
    if (event.pointerType !== 'touch') return false
    const isWide = Math.max(event.width, event.height) > HAND_WIDTH
    return (
      isPencilAtWork(event.timeStamp) ||
      (isWide && getSettings().pencil === 'used')
    )
  }

  // The side of a hand comes down bit by bit, and may be narrow at first.
  function onTouch(event: PointerEvent) {
    if (isHand(event)) hands.add(event.pointerId)
  }

  function onDown(event: PointerEvent) {
    if (event.pointerType === 'pen') {
      isPencilDown = true
      if (getSettings().pencil === 'none') chooseSetting('pencil', 'used')
    }
    onTouch(event)
  }

  function onUp(event: PointerEvent) {
    wasHandLifted = hands.delete(event.pointerId)
    if (event.pointerType !== 'pen') return
    isPencilDown = false
    pencilLifted = event.timeStamp
  }

  // A hand presses no button. A key's press of one has no count of clicks.
  function onClick(event: MouseEvent) {
    if (!wasHandLifted || event.detail === 0) return
    event.preventDefault()
    event.stopPropagation()
  }

  // An app that is put away may not hear that the pencil was lifted.
  function onHidden() {
    if (document.visibilityState === 'hidden') isPencilDown = false
  }

  // Hears of each touch before what it is on does.
  function listen(): () => void {
    const ending = new AbortController()
    const first = { capture: true, signal: ending.signal }
    window.addEventListener('pointerdown', onDown, first)
    window.addEventListener('pointermove', onTouch, first)
    window.addEventListener('pointerup', onUp, first)
    window.addEventListener('pointercancel', onUp, first)
    window.addEventListener('click', onClick, first)
    document.addEventListener('visibilitychange', onHidden, first)
    return () => ending.abort()
  }

  return { isHand, isPencilAtWork, listen }
}

export type Hand = Pick<
  ReturnType<typeof handBesidePencil>,
  'isHand' | 'isPencilAtWork'
>

// The hand that holds the pencil over an open score. It presses nothing there,
// and `isHand` tells what lies under it which touches are not its to answer.
export function useHand(): Hand {
  const [hand] = useState(handBesidePencil)
  useEffect(() => hand.listen(), [hand])
  return hand
}
