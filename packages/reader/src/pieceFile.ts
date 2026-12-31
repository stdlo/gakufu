// A Gakufu file that has the pages its score was read from in it, so that the
// two are never apart: what reads many books at once writes one for each piece.
// A Gakufu from before there were pages in a file opens it as a score.

import { fileOf, scoreFromFile, type Score } from '@gakufu/core'
import type { Layout, MeasureBox, PageLayout } from '@gakufu/omr-client'

// The pages, each a PNG, and where each measure is on them.
export type Original = { pages: Uint8Array<ArrayBuffer>[]; layout: Layout }

function base64Of(bytes: Uint8Array): string {
  // A longer run of characters than this is more than a call can be given.
  const most = 32_768
  let text = ''
  for (let at = 0; at < bytes.length; at += most) {
    text += String.fromCharCode(...bytes.subarray(at, at + most))
  }
  return btoa(text)
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))
}

export function pieceToFile(score: Score, original: Original): string {
  const { pages, layout } = original
  return JSON.stringify({
    ...fileOf(score),
    original: { pages: pages.map(base64Of), layout },
  })
}

type Fields = Record<string, unknown>

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null
}

function areNumbers(value: Fields, names: string[]): boolean {
  return names.every((name) => Number.isFinite(value[name]))
}

function isBox(value: unknown): value is MeasureBox {
  return (
    isObject(value) &&
    areNumbers(value, ['measure', 'left', 'top', 'right', 'bottom']) &&
    (value.confidence === undefined || areNumbers(value, ['confidence']))
  )
}

function isPageLayout(value: unknown): value is PageLayout {
  return (
    isObject(value) &&
    areNumbers(value, ['width', 'height']) &&
    Array.isArray(value.measures) &&
    value.measures.every(isBox)
  )
}

function originalOf(value: unknown): Original | undefined {
  if (!isObject(value) || !isObject(value.layout)) return undefined
  const { pages } = value
  const { pages: places } = value.layout
  const isWhole =
    Array.isArray(pages) &&
    pages.every((page) => typeof page === 'string') &&
    Array.isArray(places) &&
    places.every(isPageLayout) &&
    places.length === pages.length
  if (!isWhole) return undefined
  return { pages: pages.map(bytesOf), layout: { pages: places } }
}

// The score in a Gakufu file, with the id it has there, and its pages where the
// file has them. Fails with a `ScoreFileError` where it is no such file.
export function pieceFromFile(text: string): {
  score: Score
  original?: Original
} {
  const score = scoreFromFile(text)
  const file: { original?: unknown } = JSON.parse(text)
  const original = originalOf(file.original)
  return { score, ...(original && { original }) }
}
