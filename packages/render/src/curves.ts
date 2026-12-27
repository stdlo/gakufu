// What is drawn from one note to another along a voice: ties, slurs, and
// the hyphens of sung words.

import type { Event, Part } from '@gakufu/core'
import {
  Curve,
  StaveTie,
  type RenderContext,
  type Stave,
  type StaveNote,
  type TextNote,
} from 'vexflow/bravura'
import { headIndexes, type Syllable } from './engrave.ts'
import { tiesFrom, type NotePlace } from './ties.ts'

export type Played = { event: Event; note: StaveNote | undefined }

// The slurs along one voice of one staff, across the system's measures. One
// that leaves or enters the system is drawn to its edge.
export function drawSlurs(ctx: RenderContext, played: Played[]): void {
  let slurFrom: StaveNote | undefined
  let slurOpen = false
  for (const { event, note } of played) {
    if (!note) continue
    if (event.slurEnd) {
      new Curve(slurOpen ? slurFrom : undefined, note, {})
        .setContext(ctx)
        .draw()
      slurOpen = false
      slurFrom = undefined
    }
    if (event.slurStart) {
      slurFrom = note
      slurOpen = true
    }
  }
  if (slurOpen) new Curve(slurFrom, undefined, {}).setContext(ctx).draw()
}

// The ties of one part across a system that starts at measure `first`.
// `notes` holds the drawn notes of each of its measures: each staff, each
// voice, each event. A tie that leaves or enters the system is drawn to its
// edge.
export function drawTies(
  ctx: RenderContext,
  part: Part,
  first: number,
  notes: StaveNote[][][][],
): void {
  // The drawn note at a place, and which of its heads the place is.
  const headAt = (offset: number, place: NotePlace | undefined) => {
    if (!place) return undefined
    const { staff, voice, event } = place
    const note = notes[offset]?.[staff]?.[voice]?.[event]
    const written =
      part.staves[staff]?.measures[first + offset]?.voices[voice]?.events[event]
    if (!note || !written) return undefined
    return { note, head: headIndexes(written)[place.note] ?? 0 }
  }
  for (let offset = -1; offset < notes.length; offset += 1) {
    for (const { from, to } of tiesFrom(part, first + offset)) {
      const start = headAt(offset, from)
      const end = headAt(offset + (to?.isInNext ? 1 : 0), to)
      const leaves = start && !end && offset === notes.length - 1
      if (!end && !leaves) continue
      new StaveTie({
        firstNote: start?.note ?? null,
        lastNote: end?.note ?? null,
        firstIndexes: [start?.head ?? end?.head ?? 0],
        lastIndexes: [end?.head ?? start?.head ?? 0],
      })
        .setContext(ctx)
        .draw()
    }
  }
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
