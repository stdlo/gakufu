// The keys of an open song. They are nobody's while something that has the
// keyboard is open over it, and only a few are the song's while words are
// typed.

import { useEffect } from 'react'
import { isCovered } from '../leaving.ts'

// The keys that turn the page, which are those a pedal sends.
const TURNS: Record<string, 1 | -1> = {
  PageDown: 1,
  ArrowRight: 1,
  ArrowDown: 1,
  PageUp: -1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  )
}

export function useSongKeys(on: {
  undo: () => void
  redo: () => void
  turn: (direction: 1 | -1) => void
  openNeighbour: (direction: 1 | -1) => void
  togglePlaying: () => void
  toggleScrolling: () => void
  toggleText: () => void
  toggleFullScreen: () => void
  // Leaves the text, or else the full screen, or else for the list.
  leave: () => void
  saveCopy: () => void
  print: () => void
  openCommands: () => void
  openLine: () => void
  openHelp: () => void
}): void {
  // What a key does together with Ctrl, or with Command on a Mac.
  function withControl({ key, shiftKey }: KeyboardEvent) {
    switch (key.toLowerCase()) {
      case 'k':
        return on.openCommands
      case 'p':
        return on.print
      case 'z':
        return shiftKey ? on.redo : on.undo
      default:
        return undefined
    }
  }

  function alone({ key, shiftKey, target }: KeyboardEvent) {
    const direction = TURNS[key]
    if (direction) {
      const isOfList = shiftKey && key.startsWith('Page')
      return () => (isOfList ? on.openNeighbour : on.turn)(direction)
    }
    const isOnButton =
      target instanceof Element && target.closest('button, a, summary') !== null
    switch (key.toLowerCase()) {
      case ' ':
        return isOnButton ? undefined : on.togglePlaying
      case 's':
        return on.toggleScrolling
      case 'u':
        return shiftKey ? on.redo : on.undo
      case 'e':
        return on.toggleText
      case 'r':
        return on.toggleFullScreen
      case ':':
        return on.openLine
      case 'f1':
      case '?':
        return on.openHelp
      default:
        return undefined
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { key, target } = event
      const isWithControl = event.ctrlKey || event.metaKey
      // It works wherever the keys are going, in place of the browser saving
      // the page.
      if (isWithControl && key.toLowerCase() === 's') {
        event.preventDefault()
        on.saveCopy()
        return
      }
      if (event.altKey || isCovered()) return
      if (key === 'Escape') {
        on.leave()
        return
      }
      if (isTyping(target)) return
      const run = isWithControl ? withControl(event) : alone(event)
      if (!run) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
}
