// The pages the open score was recognized from, when it has any.

import { useSyncExternalStore } from 'react'
import { deleteSource, loadSource, type Source } from './db.ts'

export type OpenSource = Source & {
  // An address for each page's image, to draw it from.
  urls: string[]
  shown: boolean
  // Whether the pages have the score's place, on a small screen that shows
  // one of the two at a time beside the list of issues.
  isInFront: boolean
}

let current: OpenSource | undefined
const listeners = new Set<() => void>()

function set(next: OpenSource | undefined): void {
  current = next
  for (const listener of listeners) listener()
}

export function useSource(): OpenSource | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}

export function getSource(): OpenSource | undefined {
  return current
}

// The scores whose pages were hidden by hand on this device, by id.
const HIDDEN_KEY = 'gakufu.pagesHidden'

function hiddenByHand(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((id) => typeof id === 'string')
      : []
  } catch {
    // Storage that is blocked or holds something else has none.
    return []
  }
}

function keepHidden(id: string, isHidden: boolean): void {
  const others = hiddenByHand().filter((other) => other !== id)
  try {
    localStorage.setItem(
      HIDDEN_KEY,
      JSON.stringify(isHidden ? [...others, id] : others),
    )
  } catch {
    // A browser that blocks a site's data shows them at the next opening.
  }
}

// Opens a score's pages with it. They are in sight while the score has issues
// to look up on them, unless they were hidden by hand.
export async function openSource(
  id: string,
  hasIssues: boolean,
): Promise<void> {
  const source = await loadSource(id)
  set(
    source && {
      ...source,
      urls: source.pages.map((page) => URL.createObjectURL(page)),
      shown: hasIssues && !hiddenByHand().includes(id),
      isInFront: false,
    },
  )
}

export function closeSource(): void {
  for (const url of current?.urls ?? []) URL.revokeObjectURL(url)
  set(undefined)
}

// Shows the pages, in front where they take turns with the score, or hides
// them.
export function toggleSourceShown(): void {
  if (!current) return
  const shown = !current.shown
  keepHidden(current.id, !shown)
  set({ ...current, shown, isInFront: shown })
}

// Shows the pages, for a place on them to be looked at.
export function showSource(): void {
  if (current && !current.shown) set({ ...current, shown: true })
}

// Shows the pages where the window has room for them, the score, and the list
// of issues side by side.
export function showSourceBeside(): void {
  const hasRoom = window.matchMedia(
    '(min-width: 801px) and (min-height: 501px)',
  ).matches
  if (hasRoom) showSource()
}

// Gives the pages the score's place, or gives it back to the score.
export function turnSource(): void {
  if (!current) return
  set({ ...current, shown: true, isInFront: !current.isInFront })
}

// Gives the score its place back.
export function turnToScore(): void {
  if (current?.isInFront) set({ ...current, isInFront: false })
}

// Removes the pages from the score for good.
export async function detachSource(): Promise<void> {
  const id = current?.id
  closeSource()
  if (!id) return
  keepHidden(id, false)
  await deleteSource(id)
}
