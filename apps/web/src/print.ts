// Printing a score from the library: it has to be open and drawn first.
// The browser's print window is also where a PDF is saved from.

import { useCallback, useEffect, useRef } from 'react'
import { refuse } from './editor.ts'
import { update } from './store.ts'

// How long, in milliseconds, a browser gets to begin printing.
const PRINT_START_MS = 3000

let wanted: string | undefined

// Opens a score and has it printed once it is on the page.
export function printWhenOpen(id: string): void {
  wanted = id
  location.hash = `#/score/${encodeURIComponent(id)}`
}

// Whether the score now open was asked to be printed. It is asked once.
export function takePrintRequest(id: string): boolean {
  const isWanted = wanted === id
  wanted = undefined
  return isWanted
}

// Forgets a request whose score never opened, so that opening it later
// in the ordinary way prints nothing.
export function dropPrintRequest(): void {
  wanted = undefined
}

// The function that prints the open score. A browser that begins to print
// says so. One that never does, as in an app opened from an iPhone's Home
// Screen on some versions of iOS, gives no error, so the editor says it.
export function usePrint(): () => void {
  const timer = useRef<number>(undefined)

  useEffect(() => {
    const stopWaiting = () => window.clearTimeout(timer.current)
    window.addEventListener('beforeprint', stopWaiting)
    return () => {
      window.removeEventListener('beforeprint', stopWaiting)
      stopWaiting()
    }
  }, [])

  return useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      update((editor) =>
        refuse(
          editor,
          'The browser did not print. If Gakufu was opened from the Home ' +
            'Screen, save a copy and print it from Gakufu in Safari.',
        ),
      )
    }, PRINT_START_MS)
    window.print()
  }, [])
}
