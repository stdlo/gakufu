// Room on the server in words, and days as a person says them.

import type { ScoreRoom } from '@gakufu/place'

const MEGABYTE = 1_000_000
const GIGABYTE = 1000 * MEGABYTE

export function roomIn(bytes: number): string {
  if (bytes >= GIGABYTE) {
    return `${Number((bytes / GIGABYTE).toFixed(1))} GB`
  }
  if (bytes === 0) return '0 MB'
  if (bytes < MEGABYTE) return 'under 1 MB'
  return `${Math.floor(bytes / MEGABYTE)} MB`
}

// How much is used of how much there is, where that is known.
export function usedOf(used: number, limit: number | undefined): string {
  return limit === undefined
    ? roomIn(used)
    : `${roomIn(used)} of ${roomIn(limit)}`
}

// Scores, with what is written on pages, have a limit of their own, which most
// people never come near. From this share of it on it is said.
const NEARLY = 0.9

// How near scores are to that limit, once they are.
export function scoresUse(room: ScoreRoom): string | undefined {
  const { used, limit, count, most } = room
  if (used >= limit * NEARLY) return `Scores use ${usedOf(used, limit)}.`
  if (count >= most * NEARLY) {
    return `${count} of ${most} scores, books, and written pages.`
  }
  return undefined
}

// The day of a time in seconds as the app's English says it, with its year
// where that is another.
export function dayOf(seconds: number): string {
  const day = new Date(seconds * 1000)
  const isThisYear = day.getFullYear() === new Date().getFullYear()
  return day.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(!isThisYear && { year: 'numeric' }),
  })
}
