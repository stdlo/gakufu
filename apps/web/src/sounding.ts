import { useEffect, useState } from 'react'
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
