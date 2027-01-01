// A slider under a finger. A browser moves one only from its knob, and a press
// beside the knob jumps it there. Where the screen is what the device is worked
// with, the whole row of a slider moves it instead: by as much as the finger
// goes, from wherever the finger comes down, and a tap beside the knob is one
// step towards the tap. A mouse and the keys have the browser's own slider.

import type { PointerEvent } from 'react'
import { isHandheld } from './pointer.ts'

// How far, in CSS pixels, a finger goes before it slides and does not tap, and
// how far from the middle of the knob a tap is still on it, where it does
// nothing.
const SLIDE_START = 6
const ON_KNOB = 22

// A finger that is down on a slider's row: where its slide began, and the value
// the slider had there.
type Sliding = { pointerId: number; x: number; value: number; isOn: boolean }

let sliding: Sliding | undefined

function numberOf(text: string, otherwise: number): number {
  const number = Number.parseFloat(text)
  return Number.isFinite(number) ? number : otherwise
}

// What a slider goes from and to, and by which steps.
function rangeOf(slider: HTMLInputElement) {
  const min = numberOf(slider.min, 0)
  return { min, max: numberOf(slider.max, 100), step: numberOf(slider.step, 1) }
}

// The nearest value a slider can have.
function valueNear(slider: HTMLInputElement, value: number): number {
  const { min, max, step } = rangeOf(slider)
  const stepped = min + Math.round((value - min) / step) * step
  // A step such as 0.05 is not kept whole in sums.
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(6))
}

// Where the middle of the knob is, across the screen.
function knobOf(slider: HTMLInputElement): number {
  const { min, max } = rangeOf(slider)
  const { left, width } = slider.getBoundingClientRect()
  return left + ((Number(slider.value) - min) / (max - min)) * width
}

function sliderIn(row: Element): HTMLInputElement | null {
  return row.querySelector<HTMLInputElement>('input[type=range]')
}

// What the row of a slider is given, the slider in it, for a finger to move it.
// `onChange` is told each value the finger brings it to.
export function slidBy(onChange: (value: number) => void) {
  function change(slider: HTMLInputElement, to: number) {
    const value = valueNear(slider, to)
    if (value !== Number(slider.value)) onChange(value)
  }
  return {
    'data-slides': '',
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const slider = sliderIn(event.currentTarget)
      if (!isHandheld() || !event.isPrimary || !slider || slider.disabled) {
        return
      }
      const { pointerId, clientX: x } = event
      sliding = { pointerId, x, value: Number(slider.value), isOn: false }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const slider = sliderIn(event.currentTarget)
      if (sliding?.pointerId !== event.pointerId || !slider) return
      if (!sliding.isOn) {
        if (Math.abs(event.clientX - sliding.x) < SLIDE_START) return
        // It slides from here on, with nothing to catch up, and off the row too.
        sliding.isOn = true
        sliding.x = event.clientX
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      const { min, max } = rangeOf(slider)
      const { width } = slider.getBoundingClientRect()
      const gone = ((event.clientX - sliding.x) / width) * (max - min)
      change(slider, sliding.value + gone)
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const slider = sliderIn(event.currentTarget)
      const from = sliding
      if (from?.pointerId !== event.pointerId || !slider) return
      sliding = undefined
      const { top, bottom, left, right } = slider.getBoundingClientRect()
      // The row holds the slider's name and value too, and a tap on those is
      // not one beside the knob.
      const isBeside =
        event.clientY >= top &&
        event.clientY <= bottom &&
        event.clientX >= left &&
        event.clientX <= right
      const away = event.clientX - knobOf(slider)
      if (from.isOn || !isBeside || Math.abs(away) <= ON_KNOB) return
      change(slider, from.value + Math.sign(away) * rangeOf(slider).step)
    },
    // A finger that scrolls what the slider is in is taken by the browser.
    onPointerCancel() {
      sliding = undefined
    },
  }
}
