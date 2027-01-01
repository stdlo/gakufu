// The keys an application answers on every screen, wherever the keys are
// going, a text box included: Ctrl, or Command on a Mac, with O, F, the
// comma, and S. A browser left to itself opens a file in the tab, searches
// the page, and saves the page with them, so they are stopped everywhere,
// and the screen that is open says what each does there.

import { useEffect } from 'react'
import { isUnderTools } from './leaving.ts'

export type AppKey = 'open' | 'find' | 'options' | 'save'

const KEYS = new Map<string, AppKey>([
  ['o', 'open'],
  ['f', 'find'],
  [',', 'options'],
  ['s', 'save'],
])

const answers = new Map<AppKey, () => void>()

// Which of the app's keys a key press is, if any. AltGr, which some
// browsers report as Ctrl and Alt together, types a character of its own.
export function appKeyOf(event: KeyboardEvent): AppKey | undefined {
  const isWithControl = event.ctrlKey || event.metaKey
  if (!isWithControl || event.altKey || event.shiftKey) return undefined
  return KEYS.get(event.key.toLowerCase())
}

// Starts answering the app's keys. The screen under the tools answers none
// of them, and Options is then the tools' own.
export function keepAppKeys(): void {
  window.addEventListener('keydown', (event) => {
    const key = appKeyOf(event)
    if (!key) return
    event.preventDefault()
    if (event.repeat || (key !== 'options' && isUnderTools())) return
    answers.get(key)?.()
  })
}

// Says what one of the app's keys does while the caller is on the screen.
export function useAppKey(key: AppKey, answer: (() => void) | undefined): void {
  useEffect(() => {
    if (!answer) return undefined
    answers.set(key, answer)
    return () => {
      if (answers.get(key) === answer) answers.delete(key)
    }
  })
}
