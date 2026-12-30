// How long a song takes, as it is written: "3:20", or "1:02:05" past an hour.

import { LEAST, MOST } from './checked.ts'

export function durationText(duration: number): string {
  const [seconds, minutes] = [duration % 60, Math.floor(duration / 60) % 60]
  const hours = Math.floor(duration / 3600)
  const parts = hours > 0 ? [hours, minutes, seconds] : [minutes, seconds]
  return parts
    .map((part, index) => String(part).padStart(index === 0 ? 1 : 2, '0'))
    .join(':')
}

// The seconds in what is typed, as "3:20" or "200", or nothing for what no song
// takes.
export function durationTyped(typed: string): number | undefined {
  const isTime = /^\d{1,5}$|^(?:\d{1,2}:)?\d{1,3}:[0-5]\d$/.test(typed.trim())
  if (!isTime) return undefined
  const seconds = typed
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0)
  return seconds >= LEAST.duration && seconds <= MOST.duration
    ? seconds
    : undefined
}

// So many times as long or as short, by a second at least, for a song that is
// to go a little slower or faster.
export function durationTimes(duration: number, times: number): number {
  const wanted = Math.round(duration * times)
  const changed =
    times > 1 ? Math.max(wanted, duration + 1) : Math.min(wanted, duration - 1)
  return Math.min(Math.max(changed, LEAST.duration), MOST.duration)
}
