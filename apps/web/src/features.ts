// The features being tried, and whether each is on in this browser. The server
// a person syncs with says so where its admin has set it, and otherwise the
// build does, as for everyone who doesn't sync.
//
// Whatever offers a feature asks `isTried`, or `useTried` in a component, and
// nothing else in the app knows of switches. What reads, draws, plays, or stores
// a score asks neither, so that a score is the same whoever opens it.

import type { FeaturesOn } from '@gakufu/place/protocol'
import { useSyncExternalStore } from 'react'
import { FEATURES, type Feature, type FeatureName } from './featureList.ts'
import { addressNow, isAnyHeld, onPlaceChange } from './place.ts'

// What a server said last, which holds with no network too. It counts only
// while that server is the one this browser syncs with.
type Said = { address: string; on: FeaturesOn }

const KEY = 'gakufu.features'

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    // A browser that keeps nothing has no server either.
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSaid(value: unknown): value is Said {
  return (
    isRecord(value) &&
    typeof value.address === 'string' &&
    isRecord(value.on) &&
    Object.values(value.on).every((isOn) => typeof isOn === 'boolean')
  )
}

function saidIn(text: string | null): Said | undefined {
  try {
    const read: unknown = JSON.parse(text ?? 'null')
    return isSaid(read) ? read : undefined
  } catch {
    // Stored text that isn't JSON is as good as nothing stored.
    return undefined
  }
}

let said = saidIn(stored())

function onNow(): FeaturesOn {
  const isOurs = said !== undefined && said.address === addressNow()
  return Object.fromEntries(
    Object.entries<Feature>(FEATURES).map(([name, { isOn }]) => [
      name,
      (isOurs ? said?.on[name] : undefined) ?? isOn,
    ]),
  )
}

let on = onNow()
const listeners = new Set<() => void>()

// Has what was said hold, but not while a score is open: a feature that went
// while somebody was using it would take what they had begun with it.
function settle(): void {
  if (isAnyHeld()) return
  on = onNow()
  for (const listener of listeners) listener()
}

onPlaceChange(settle)

// What another tab was told holds in this one too.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return
  said = saidIn(event.newValue)
  settle()
})

// Takes what the server at `address` says is on. One that says nothing leaves
// it to the build.
export function noteFeatures(address: string, features: FeaturesOn = {}): void {
  const next: Said = { address, on: features }
  const text = JSON.stringify(next)
  if (text === JSON.stringify(said)) return
  said = next
  try {
    localStorage.setItem(KEY, text)
  } catch {
    // It holds until the page is closed, and is then said again.
  }
  settle()
}

export function isTried(name: FeatureName): boolean {
  return on[name] === true
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTried(name: FeatureName): boolean {
  return useSyncExternalStore(subscribe, () => isTried(name))
}
