// The tablature under a staff of one system, laid out and drawn.

import { MAX_VOICES, type Event, type Neck, type Score } from '@gakufu/core'
import type { RenderContext, Voice } from 'vexflow/bravura'
import type { EngravedStaff } from './engrave.ts'
import type { Edges } from './figures.ts'
import { partOf, soundingOf, tabTuning, type StaffSlot } from './staff.ts'
import { drawAlongStrings, type OnTab } from './tabMarks.ts'

// The events of a voice beside a system, for what comes in from the one before
// it and goes out to the one after it.
export type Beside = { before: Event | undefined; after: Event | undefined }

export type TabLayout = {
  // The voices on it, of each measure.
  voices: Voice[][]
  // The neck it is for.
  neck: Neck
  // Of each voice, its events with their frets.
  played: OnTab[][]
}

// The tablature under a staff on a system that starts at measure `first`, if
// it has one.
export function layOutTab(
  score: Score,
  slot: StaffSlot,
  first: number,
  measures: { engraved: EngravedStaff }[],
): TabLayout | undefined {
  const tuning = tabTuning(score, slot)
  if (!tuning) return undefined
  const { capo = 0 } = partOf(score, slot)
  const sounding = soundingOf(score, slot)
  return {
    voices: measures.map(({ engraved }) => engraved.tabVoices),
    neck: { tuning, capo },
    played: Array.from({ length: MAX_VOICES }, (_, voice) =>
      measures.flatMap(({ engraved }, offset) =>
        (sounding[first + offset]?.voices[voice]?.events ?? []).map(
          (event, at) => ({ event, note: engraved.tabNotes[voice]?.[at] }),
        ),
      ),
    ),
  }
}

// Draws what leads along the strings of the tablature. `beside` has the events
// beside the system for each voice.
export function drawStrings(
  ctx: RenderContext,
  { neck, played }: TabLayout,
  beside: Beside[],
  edges: Edges,
): void {
  played.forEach((events, voice) => {
    const { before, after } = beside[voice] ?? {}
    drawAlongStrings(ctx, events, { before, after }, neck, edges)
  })
}
