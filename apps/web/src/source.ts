// The pages the open score was recognized from, when it has any.

import { useSyncExternalStore } from 'react'
import { deleteSource, loadSource, type Source } from './db.ts'

export type OpenSource = Source & {
  // An address for each page's image, to draw it from.
  urls: string[]
  shown: boolean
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

export async function openSource(id: string): Promise<void> {
  const source = await loadSource(id)
  set(
    source && {
      ...source,
      urls: source.pages.map((page) => URL.createObjectURL(page)),
      shown: true,
    },
  )
}

export function closeSource(): void {
  for (const url of current?.urls ?? []) URL.revokeObjectURL(url)
  set(undefined)
}

export function toggleSourceShown(): void {
  if (current) set({ ...current, shown: !current.shown })
}

// Shows the pages, for a place on them to be looked at.
export function showSource(): void {
  if (current && !current.shown) set({ ...current, shown: true })
}

// Removes the pages from the score for good.
export async function detachSource(): Promise<void> {
  const id = current?.id
  closeSource()
  if (id) await deleteSource(id)
}
