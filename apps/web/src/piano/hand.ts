// What plays the piano's keys: a pointer, fingers, a computer's keys, or an
// instrument's, all by the same rules. A key sounds as it goes down, as a
// piano's does. While editing it writes as it is let go: a finger that slides
// the keyboard writes nothing, and only then is it told which keys were held
// together.

import { measureMetaAt, partAt, pitchFromMidi, soundOf } from '@gakufu/core'
import { useSyncExternalStore } from 'react'
import { pastRange } from '../chordNotes.ts'
import { partAtSelection, refuse, type Editor } from '../editor.ts'
import { typeKeys } from '../entry.ts'
import { keepingTyped } from '../keepingTyped.ts'
import { soundKey } from '../playback.ts'
import { getEditor, update } from '../store.ts'
import {
  dropped,
  droppedFrom,
  kept,
  letGo,
  letGoKept,
  struck,
  type Held,
  type Press,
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

function write(midis: number[]): void {
  if (midis.length === 0 || getEditor().mode.name === 'view') return
  keepingTyped((editor) => typeKeys(editor, midis))
}

// Puts a key down, in the sound of the part the keyboard is for. A note that
// the part's instrument has not got is refused.
export function strike(press: Press, midi: number, now: number): void {
  const editor = getEditor()
  const { score } = editor
  const part = partAt(score, partAtSelection(editor))
  const pitch = pitchFromMidi(midi, measureMetaAt(score, measureOf(editor)).key)
  const past = pastRange(part, [pitch])
  if (past) {
    update((current) => refuse(current, past))
    return
  }
  soundKey(pitch, { instrument: part.instrument, sound: soundOf(part) })
  setHeld(struck(held, press, midi, now))
}

// Lets go of the key that this press put down, if one is.
export function lift(press: Press, now: number): void {
  const { held: left, writes } = letGo(held, press, now)
  setHeld(left)
  write(writes)
}

// Lets a key go that was not played after all.
export function drop(press: Press): void {
  setHeld(dropped(held, press))
}

// Lets go of what is held from somewhere, with nothing written.
export function dropFrom(from: string): void {
  setHeld(droppedFrom(held, from))
}

// A pointer has one finger. With Shift down a key it presses stays down, and
// pressed again it goes.
export function strikeKept(midi: number, now: number): void {
  const press = { from: 'shift', key: midi }
  if (held.some((key) => key.midi === midi && key.isKept)) {
    drop(press)
    return
  }
  strike(press, midi, now)
  setHeld(kept(held, midi))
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
