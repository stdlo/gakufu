import { fromRoot, semitoneOf, type Chord } from '@gakufu/theory'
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

// The names of the notes shown, however high each is and whichever is lowest.
function soundsOf(shown: Shown | undefined): string {
  if (!shown || 'symbol' in shown) return ''
  const notes = shown.events.flatMap((event) => event.notes)
  return [...new Set(notes.map(semitoneOf))].toSorted((a, b) => a - b).join(' ')
}

// The name picked for a chord in the score, from its root, and how to pick one.
// The chord keeps it as it is turned from one inversion to another.
export function usePickedRoot(
  shown: Shown | undefined,
): [string | undefined, (chord: Chord) => void] {
  const over = soundsOf(shown)
  const [pick, setPick] = useState<{ over: string; name: string }>()
  return [
    pick?.over === over ? pick.name : undefined,
    (chord) => setPick({ over, name: fromRoot(chord).name }),
  ]
}
