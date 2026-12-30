import { useState } from 'react'
import type { Shown } from './shown.ts'

// Which of the names that fit was picked, and how to pick one. It belongs to
// the notes it was picked for, and gives way when others are shown.
export function usePickedName(
  shown: Shown | undefined,
): [number, (name: number) => void] {
  const over = JSON.stringify(shown ?? null)
  const [pick, setPick] = useState({ over, name: 0 })
  return [
    pick.over === over ? pick.name : 0,
    (name: number) => setPick({ over, name }),
  ]
}
