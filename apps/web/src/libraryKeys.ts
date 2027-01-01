// The arrows walk the library's rows, as they walk a list in any
// application: down goes to the part of the next row that opens it and up to
// the one before, and from the search box, or from nowhere, down goes to the
// first. Enter opens the row the keyboard is on, as the browser has it.

import { useEffect } from 'react'
import { isUnderTools } from './leaving.ts'

const OPENERS = '.library .rows :is(a[href], summary)'
// Where the keyboard is when it is on no row and on nothing with arrows of
// its own.
const BEFORE_ROWS = 'body, .scroll-box, .rows, #search input'

function walk(event: KeyboardEvent): void {
  const { key, target } = event
  const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : undefined
  const isHeld = event.ctrlKey || event.metaKey || event.altKey
  if (!step || isHeld || event.shiftKey || !(target instanceof HTMLElement)) {
    return
  }
  const isCovered =
    isUnderTools() ||
    document.querySelector(':popover-open, [role=menu]') !== null
  if (isCovered) return
  const openers = [...document.querySelectorAll<HTMLElement>(OPENERS)].filter(
    (opener) => opener.checkVisibility(),
  )
  const at = openers.indexOf(target)
  const isBefore = at < 0 && step === 1 && target.matches(BEFORE_ROWS)
  if (at < 0 && !isBefore) return
  const next = openers[at + step]
  if (!next) return
  event.preventDefault()
  next.focus()
}

export function useRowKeys(): void {
  useEffect(() => {
    window.addEventListener('keydown', walk)
    return () => window.removeEventListener('keydown', walk)
  }, [])
}
