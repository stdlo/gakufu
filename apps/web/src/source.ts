// The pages the open score was recognized from, when it has any, and
// which of its measures still want a look.

import { unevenMeasures, unsureOfTakes, type Score } from '@gakufu/core'
import type { MeasureBox } from '@gakufu/omr-client'
import { useSyncExternalStore } from 'react'
import {
  deleteSource,
  loadChecked,
  loadSource,
  saveChecked,
  type Source,
} from './db.ts'
import { refuse } from './editor.ts'
import { update } from './store.ts'

// At or below this, the engine was unsure enough of a measure to show
// it. On the scores the service was tried with, nearly every measure at
// 0.6 or below was wrong, and about a quarter of those above it.
const UNSURE = 0.6

const CHECKED_NOT_STORED =
  'The browser refused to store that this measure is checked, so it will be ' +
  'tinted again the next time the score is opened.'

export type OpenSource = Source & {
  // The recognized measures the owner has looked at and passed.
  checked: number[]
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
      checked: await loadChecked(id),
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

// Removes the pages from the score for good.
export async function detachSource(): Promise<void> {
  const id = current?.id
  closeSource()
  if (id) await deleteSource(id)
}

// Records that a recognized measure has been looked at and is right. The mark
// lasts only while the score is open when the browser refuses to store it.
export function markChecked(recognized: number): void {
  if (!current || current.checked.includes(recognized)) return
  const checked = [...current.checked, recognized]
  set({ ...current, checked })
  saveChecked(current.id, checked).catch(() => {
    if (current) update((editor) => refuse(editor, CHECKED_NOT_STORED))
  })
}

// A score just read from pages, with each measure tied to its place on
// them, which it keeps when measures are added or removed around it.
export function tiedToPages(score: Score): Score {
  return {
    ...score,
    measures: score.measures.map((meta, index) => ({
      ...meta,
      recognized: index,
    })),
  }
}

export function boxesOf(source: Source): MeasureBox[] {
  return source.layout.pages.flatMap((page) => page.measures)
}

// The score's measures the engine was unsure of and nobody has passed.
export function unsureMeasures(score: Score, source: OpenSource): number[] {
  const unsure = new Set(
    boxesOf(source)
      .filter(
        (box) =>
          box.confidence !== undefined &&
          box.confidence <= UNSURE &&
          !source.checked.includes(box.measure),
      )
      .map((box) => box.measure),
  )
  return score.measures.flatMap((meta, index) =>
    meta.recognized !== undefined && unsure.has(meta.recognized) ? [index] : [],
  )
}

// Every measure that wants a look, in order: the ones that don't add up,
// the ones the engine was unsure of, and the ones a take was unsure of.
export function problemMeasures(score: Score): number[] {
  const unsure = current ? unsureMeasures(score, current) : []
  const heard = unsureOfTakes(score).map(({ measure }) => measure)
  return [...new Set([...unevenMeasures(score), ...unsure, ...heard])].toSorted(
    (a, b) => a - b,
  )
}
