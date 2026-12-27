// What is drawn from one note to another along a voice: ties, slurs, and
// the hyphens of sung words.

import { midiNumber, type Event } from '@gakufu/core'
import {
  Curve,
  StaveTie,
  type RenderContext,
  type Stave,
  type StaveNote,
  type TextNote,
} from 'vexflow/bravura'
import type { Syllable } from './engrave.ts'

// The index of each note of an event among its noteheads, lowest first,
// which is how VexFlow numbers them.
export function headIndexes(event: Event): number[] {
  const order = event.notes
    .map((note, index) => ({ midi: midiNumber(note), index }))
    .toSorted((a, b) => a.midi - b.midi)
  const indexes: number[] = []
  order.forEach((entry, head) => {
    indexes[entry.index] = head
  })
  return indexes
}

export type Played = { event: Event; note: StaveNote | undefined }

// Ties and slurs along one voice of one staff, across the system's
// measures. One that leaves or enters the system is drawn to its edge.
export function drawCurves(
  ctx: RenderContext,
  played: Played[],
  before: Event | undefined,
): void {
  let slurFrom: StaveNote | undefined
  let slurOpen = false
  played.forEach(({ event, note }, position) => {
    if (!note) return
    const earlier = position === 0 ? before : played[position - 1]?.event
    const earlierNote = position === 0 ? undefined : played[position - 1]?.note
    const heads = headIndexes(event)
    event.notes.forEach((pitch, index) => {
      const tiedFrom = earlier?.notes.findIndex(
        (other) => other.tieToNext && midiNumber(other) === midiNumber(pitch),
      )
      if (earlier && tiedFrom !== undefined && tiedFrom >= 0) {
        const head = heads[index] ?? 0
        new StaveTie({
          firstNote: earlierNote ?? null,
          lastNote: note,
          firstIndexes: [headIndexes(earlier)[tiedFrom] ?? 0],
          lastIndexes: [head],
        })
          .setContext(ctx)
          .draw()
      }
      const isLast = position === played.length - 1
      if (pitch.tieToNext && isLast) {
        const head = heads[index] ?? 0
        new StaveTie({
          firstNote: note,
          lastNote: null,
          firstIndexes: [head],
          lastIndexes: [head],
        })
          .setContext(ctx)
          .draw()
      }
    })
    if (event.slurStart) {
      slurFrom = note
      slurOpen = true
    }
    if (event.slurEnd) {
      new Curve(slurOpen ? slurFrom : undefined, note, {})
        .setContext(ctx)
        .draw()
      slurOpen = false
      slurFrom = undefined
    }
  })
  if (slurOpen) new Curve(slurFrom, undefined, {}).setContext(ctx).draw()
}

export type Sung = Syllable & { stave: Stave }

// Where a centred text note's text starts and ends, which VexFlow works
// out as it draws: around the middle of the note's place in its beat.
function textSpan(note: TextNote): { left: number; right: number } {
  const middle =
    note.getAbsoluteX() + note.checkTickContext().getMetrics().glyphPx / 2
  const half = note.getWidth() / 2
  return { left: middle - half, right: middle + half }
}

// The hyphens of words sung over several notes, each drawn midway
// between its syllable and the next one of the verse. After the last
// syllable of a system it follows its syllable closely.
export function drawHyphens(ctx: RenderContext, sung: Sung[]): void {
  const verses = new Set(sung.map((syllable) => syllable.verse))
  for (const verse of verses) {
    const line = sung.filter((syllable) => syllable.verse === verse)
    line.forEach((syllable, index) => {
      if (!syllable.hyphenAfter) return
      const end = textSpan(syllable.note).right
      const next = line[index + 1]
      ctx.save()
      ctx.setFont(syllable.note.fontInfo)
      const width = ctx.measureText('-').width
      const x = next ? (end + textSpan(next.note).left - width) / 2 : end + 2
      ctx.fillText('-', x, syllable.stave.getYForLine(syllable.line))
      ctx.restore()
    })
  }
}
