import { useEffect, useState } from 'react'
import type { StaffTime } from '@gakufu/core'
import { soundingEvents, type NoteGroup } from './playback.ts'

const FOLLOW_MS = 150

function sameGroups(
  a: NoteGroup[] | undefined,
  b: NoteGroup[] | undefined,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// The notes that sound now, followed while the score plays, or nothing while
// it doesn't.
export function useSounding(): NoteGroup[] | undefined {
  const [sounding, setSounding] = useState<NoteGroup[]>()
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = soundingEvents()
      setSounding((before) => (sameGroups(before, now) ? before : now))
    }, FOLLOW_MS)
    return () => window.clearInterval(timer)
  }, [])
  return sounding
}

// When the last of the events that sound started while the score plays, and
// through a rest when the one before it did. Nothing while it doesn't play.
export function useLastHeard(
  sounding: NoteGroup[] | undefined,
): StaffTime | undefined {
  const [last, setLast] = useState<StaffTime>()
  const heard = sounding
    ?.map(({ time }) => time)
    .toSorted((a, b) => a.measure - b.measure || a.tick - b.tick)
    .at(-1)
  const now = sounding && (heard ?? last)
  if (now?.measure === last?.measure && now?.tick === last?.tick) return last
  setLast(now)
  return now
}
