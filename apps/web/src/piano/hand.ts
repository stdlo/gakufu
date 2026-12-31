// What plays the piano's keys: a pointer, fingers, a computer's keys, or an
// instrument's, all by the same rules. A key sounds as it goes down, as a
// piano's does. While editing it writes as it is let go: a finger that slides
// the keyboard writes nothing, and only then is it told which keys were held
// together.

import { measureMetaAt, partAt, pitchFromMidi, soundOf } from '@gakufu/core'
import { useSyncExternalStore } from 'react'
import { partAtSelection, type Editor } from '../editor.ts'
import { typeKeys } from '../entry.ts'
import { keepingTyped } from '../keepingTyped.ts'
import { soundKey } from '../playback.ts'
import { getEditor } from '../store.ts'
import {
  dropped,
  keptOrNot,
  letGo,
  letGoKept,
  struck,
  type Held,
} from './held.ts'

let held: Held[] = []
const listeners = new Set<() => void>()

function setHeld(keys: Held[]): void {
  held = keys
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useHeld(): Held[] {
  return useSyncExternalStore(subscribe, () => held)
}

// The measure the selection is in, or else the cursor.
export function measureOf({ selection, cursor, score }: Editor): number {
  return Math.min(
    selection?.head.measure ?? cursor.measure,
    score.measures.length - 1,
  )
}

// Sounds a key in the sound of the part the keyboard is for.
function sound(midi: number): void {
  const editor = getEditor()
  const { score } = editor
  const { key } = measureMetaAt(score, measureOf(editor))
  const part = partAt(score, partAtSelection(editor))
  soundKey(pitchFromMidi(midi, key), {
    instrument: part.instrument,
    sound: soundOf(part),
  })
}

function write(midis: number[]): void {
  if (midis.length === 0 || getEditor().mode.name === 'view') return
  keepingTyped((editor) => typeKeys(editor, midis))
}

export function strike(midi: number, now: number): void {
  sound(midi)
  setHeld(struck(held, midi, now))
}

export function lift(midi: number, now: number): void {
  const { held: left, writes } = letGo(held, midi, now)
  setHeld(left)
  write(writes)
}

// Lets a key go that was not played after all.
export function drop(midi: number): void {
  setHeld(dropped(held, midi))
}

// A pointer has one finger. With Shift down a key it presses stays down, and
// pressed again it goes.
export function strikeKept(midi: number, now: number): void {
  const wasKept = held.some((key) => key.midi === midi && key.isKept)
  if (!wasKept) strike(midi, now)
  setHeld(keptOrNot(held, midi, wasKept))
}

export function liftKept(): void {
  const { held: left, writes } = letGoKept(held)
  setHeld(left)
  write(writes)
}

// Lets every key go with nothing written, as when the window is left with one
// down and nothing will say that it came up.
export function dropAll(): void {
  setHeld([])
}
