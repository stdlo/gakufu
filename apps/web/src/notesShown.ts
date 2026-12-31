// The notes the fingering window is about: those that sound while the score
// plays, and otherwise those that are selected.

import {
  clefOf,
  eventAt,
  midiNumber,
  placesTogether,
  staffMeasureAt,
  struckWith,
  type EventRef,
  type Score,
  type TabPosition,
} from '@gakufu/core'
import type { Guitar } from '@gakufu/theory'
import { useMemo } from 'react'
import type { Shown, ShownEvent } from './chords/shown.ts'
import { selected } from './editor.ts'
import { timeOf } from './hands.ts'
import type { NoteGroup } from './playback.ts'
import { useSounding } from './sounding.ts'
import { useEditor } from './store.ts'

export type NotesShown = { groups: NoteGroup[]; isSounding: boolean }

export function groupAt(score: Score, at: EventRef): NoteGroup {
  return {
    at,
    time: timeOf(score, at),
    clef: clefOf(score, at),
    notes: eventAt(score, at).notes,
    among: struckWith(staffMeasureAt(score, at), at),
  }
}

export function useNotesShown(): NotesShown {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const mode = useEditor((editor) => editor.mode)
  const sounding = useSounding()
  return useMemo(
    () => ({
      groups:
        sounding ??
        selected({ score, selection, mode }).map((at) => groupAt(score, at)),
      isSounding: sounding !== undefined,
    }),
    [score, selection, mode, sounding],
  )
}

// Where each note of a group is on the neck: where the tablature has it beside
// the others struck with it, sounding or not.
export function placesOf(
  { at, notes, among }: NoteGroup,
  guitar: Guitar,
): (TabPosition | undefined)[] {
  const places = placesTogether(among, guitar)[at.voice] ?? []
  return notes.map((note) => places[among[at.voice]?.indexOf(note) ?? -1])
}

// A passage's events without the notes that only hold a tie on from the
// event before, which are not played again. The others keep their places.
function withoutTiedOn(groups: NoteGroup[], guitar: Guitar): ShownEvent[] {
  return groups.map((group, index) => {
    const places = placesOf(group, guitar)
    const before = groups[index - 1]?.notes ?? []
    const held = new Set(
      before.filter((note) => note.tieToNext).map((note) => midiNumber(note)),
    )
    return {
      clef: group.clef,
      measure: group.at.measure,
      notes: group.notes
        .map((note, at) => ({ ...note, ...places[at] }))
        .filter((note) => !held.has(midiNumber(note))),
    }
  })
}

// The notes as a chord, a note, or a passage, or nothing where there are none.
export function shownOf(
  score: Score,
  { groups, isSounding }: NotesShown,
  guitar: Guitar,
): Shown | undefined {
  const [only, ...others] = groups
  // A chord symbol is shown for the one event it stands on.
  if (only && others.length === 0 && !isSounding) {
    const { chordSymbol: symbol, notes } = eventAt(score, only.at)
    const isGuitars = score.parts[only.at.part]?.instrument === 'guitar'
    if (symbol) return isGuitars ? { symbol, notes, guitar } : { symbol }
  }
  // Notes sounding together are a chord; ones selected one after another are
  // a passage.
  const events = (isSounding ? groups : withoutTiedOn(groups, guitar)).filter(
    (group) => group.notes.length > 0,
  )
  if (events.length === 0) return undefined
  return { events, isPassage: !isSounding && events.length > 1 }
}
