// The pages the open score was recognized from, when it has any.

import { useSyncExternalStore } from 'react'
import { deleteSource, loadSource, type Source } from './db.ts'
import { isHiddenByHand, keepHidden } from './hiddenPages.ts'
import { hasPlace } from './place.ts'

export type OpenSource = Source & {
  // An address for each page's image, to draw it from.
  urls: string[]
  shown: boolean
}

let current: OpenSource | undefined
// The score whose pages are asked for.
let opened: string | undefined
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

// Opens a score's pages with it. They are in sight while the score has issues
// to look up on them, unless they were hidden by hand.
export async function openSource(
  id: string,
  hasIssues: boolean,
): Promise<void> {
  opened = id
  show(await loadSource(id), hasIssues)
  if (current || !hasPlace()) return
  // Another device may have sent them. The score does not wait for that.
  void bringSource(id, hasIssues).catch(() => undefined)
}

async function bringSource(id: string, hasIssues: boolean): Promise<void> {
  const { bringScan } = await import('./book/bringing.ts')
  await bringScan(id, false)
  const source = await loadSource(id)
  if (source && opened === id) show(source, hasIssues)
}

function show(source: Source | undefined, hasIssues: boolean): void {
  set(
    source && {
      ...source,
      urls: source.pages.map((page) => URL.createObjectURL(page)),
      shown: hasIssues && !isHiddenByHand(source.id),
    },
  )
}

export function closeSource(): void {
  opened = undefined
  for (const url of current?.urls ?? []) URL.revokeObjectURL(url)
  set(undefined)
}

// Shows the pages, or hides them.
export function toggleSourceShown(): void {
  if (!current) return
  const shown = !current.shown
  keepHidden(current.id, !shown)
  set({ ...current, shown })
}

// Puts the whole pages away for the line of them that is looked at, which is no
// word of whether they are wanted the next time.
export function foldSource(): void {
  if (current?.shown) set({ ...current, shown: false })
}

// Removes the pages from the score for good.
export async function detachSource(): Promise<void> {
  const id = current?.id
  closeSource()
  if (!id) return
  keepHidden(id, false)
  await deleteSource(id)
}
