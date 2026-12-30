// The instruments a score's fingering is shown on besides its own, as they
// were asked for on this device.

import type { Instrument } from '@gakufu/core'
import { useSyncExternalStore } from 'react'
import { INSTRUMENTS } from './instrument.ts'

const KEY = 'gakufu.alsoOn'

// By the score's id. A score with none is not in it.
type Asked = Record<string, unknown>

function load(): Asked {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return stored && typeof stored === 'object' ? { ...stored } : {}
  } catch {
    // Storage that is blocked or holds something else has none.
    return {}
  }
}

let asked = load()
// Whether the browser keeps what was asked for. One that blocks a site's data
// refuses, and it then lasts until the page is closed.
let isKept = true
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setAlsoOn(id: string, instruments: Instrument[]): void {
  // Read again first, so what another tab asked for or took off stays so.
  const { [id]: _, ...others } = isKept ? load() : asked
  asked = instruments.length > 0 ? { ...others, [id]: instruments } : others
  try {
    localStorage.setItem(KEY, JSON.stringify(asked))
  } catch {
    isKept = false
  }
  changed()
}

function changed(): void {
  for (const listener of listeners) listener()
}

// What another tab asks for or takes off shows in this one too.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return
  asked = load()
  changed()
})

export function useAlsoOn(id: string): Instrument[] {
  const stored = useSyncExternalStore(subscribe, () => asked[id])
  return Array.isArray(stored)
    ? INSTRUMENTS.filter((instrument) => stored.includes(instrument))
    : []
}
