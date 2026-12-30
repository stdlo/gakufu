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
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setAlsoOn(id: string, instruments: Instrument[]): void {
  const { [id]: _, ...others } = { ...asked, ...load() }
  asked = instruments.length > 0 ? { ...others, [id]: instruments } : others
  try {
    localStorage.setItem(KEY, JSON.stringify(asked))
  } catch {
    // A browser that blocks a site's data has them until the page is closed.
  }
  for (const listener of listeners) listener()
}

export function useAlsoOn(id: string): Instrument[] {
  const stored = useSyncExternalStore(subscribe, () => asked[id])
  return Array.isArray(stored)
    ? INSTRUMENTS.filter((instrument) => stored.includes(instrument))
    : []
}
