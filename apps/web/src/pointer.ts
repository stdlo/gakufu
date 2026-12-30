// What the app is worked with: a mouse, a finger, or a keyboard. The pointer
// that was used last has the bars made for it, on a laptop with a touch
// screen too, and what the app says of what to press names a key where a key
// or the mouse was pressed last, and the button where it was a finger.

import { useSyncExternalStore } from 'react'

export type Pointer = 'mouse' | 'touch'

// Whose words a sentence uses for what is pressed.
export type By = 'keys' | 'touch'

// A sentence that names something to press, in the words of each.
export type Told = Record<By, string>

// Whether the screen itself is what the device is worked with, as a phone's
// and a tablet's is, whatever else is joined to it.
export function isHandheld(): boolean {
  return window.matchMedia('(pointer: coarse)').matches
}

// The pointer whose bars are shown, and what was pressed last. Until
// something is pressed the device says.
let pointer: Pointer | undefined
let last: By | undefined
let isKeyPressed = false

function currentPointer(): Pointer {
  return pointer ?? (isHandheld() ? 'touch' : 'mouse')
}

export function pressedBy(): By {
  return last ?? (currentPointer() === 'touch' ? 'touch' : 'keys')
}

// A sentence as it is said to whoever pressed last.
export function inWords(told: Told | string): string {
  return typeof told === 'string' ? told : told[pressedBy()]
}

const listeners = new Set<() => void>()
const holders = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function tellAll(): void {
  for (const listener of listeners) listener()
}

export function usePointer(): Pointer {
  return useSyncExternalStore(subscribe, currentPointer)
}

export function useHasKeyboard(): boolean {
  return useSyncExternalStore(subscribe, hasKeyboard)
}

// Calls `hold` as the bars are about to change from one pointer's to the
// other's, with the page still as it was.
export function onPointerChange(hold: () => void): () => void {
  holders.add(hold)
  return () => holders.delete(hold)
}

// Whether there is a keyboard to give key hints for. A computer with a mouse
// has one. A phone or a tablet may, and nothing says so before a key of it is
// pressed.
function hasKeyboard(): boolean {
  return isKeyPressed || currentPointer() === 'mouse'
}

function show(): void {
  const { documentElement: root } = document
  root.dataset.pointer = currentPointer()
  root.toggleAttribute('data-keys', hasKeyboard())
}

function change(to: Pointer): void {
  if (to === currentPointer()) return
  for (const hold of holders) hold()
  pointer = to
  show()
  tellAll()
}

// A key that goes to a text box may be one of the keys on the screen, which
// come up for nothing else.
function onKeyDown({ target }: KeyboardEvent): void {
  if (target instanceof Element && target.matches('input, textarea')) return
  last = 'keys'
  if (isKeyPressed) return
  isKeyPressed = true
  show()
  tellAll()
}

// Listens from the start of the visit, in the library too, and puts on the
// page, for the stylesheets, the pointer and whether there are keys to name.
export function followPointer(): void {
  let pressing = currentPointer()
  show()
  window.addEventListener('keydown', onKeyDown, { capture: true })
  window.addEventListener(
    'pointerdown',
    ({ pointerType }) => {
      pressing = pointerType === 'mouse' ? 'mouse' : 'touch'
      last = pressing === 'mouse' ? 'keys' : 'touch'
    },
    { capture: true },
  )
  // The bars change once the press is over, so that it lands on what it was
  // made for. A key that presses a button is a click with none counted.
  window.addEventListener(
    'click',
    ({ detail }) => {
      if (detail > 0) setTimeout(() => change(pressing))
    },
    { capture: true },
  )
}
