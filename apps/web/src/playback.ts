// Playing the open score.

import {
  measureTicks,
  midiNumber,
  performScore,
  ticksPlayed,
  timeOfEvent,
  type Clef,
  type Cursor,
  type Instrument,
  type Note,
  type Performance,
  type Pitch,
  type Score,
} from '@gakufu/core'
import { Player } from '@gakufu/playback'
import { selected, type Selection } from './editor.ts'
import { getEditor } from './store.ts'

const player = new Player()
let performance: Performance | undefined
// What was playing when it was paused, so the same key carries on from
// there; anything else starts again from the selected note.
let paused: { score: Score; selection: Selection | undefined } | undefined

export function isPlaying(): boolean {
  return player.isPlaying
}

// Plays from the first selected note, or pauses. After a pause with nothing
// changed, it carries on from where it stopped.
export function togglePlayback(): void {
  const editor = getEditor()
  const { score, selection } = editor
  if (player.isPlaying) {
    player.pause()
    paused = { score, selection }
    return
  }
  const hasMore = performance && player.position < performance.length
  if (paused?.score === score && paused.selection === selection && hasMore) {
    void player.play()
    return
  }
  paused = undefined
  performance = performScore(score)
  player.load(performance)
  const [first] = selected(editor)
  const from = first && timeOfEvent(score, performance, first)
  void player.play(from ?? 0)
}

// Stops, and keeps the speed chosen for the score.
export function stopPlayback(): void {
  player.stop()
  paused = undefined
}

// Stops for good, as its score is closed. The next one starts at its own
// speed.
export function closePlayback(): void {
  stopPlayback()
  player.setTempoScale(1)
}

export function setSpeed(scale: number): void {
  player.setTempoScale(scale)
}

// Where the sound is now, as a place in the score's top staff.
export function playhead(): Cursor | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const measure = performance.measures.findLast((m) => m.start <= position)
  const meta = measure && getEditor().score.measures[measure.measure]
  if (!measure || !meta) return undefined
  // A fermata holds the playhead where the sound is held.
  const end = measure.start + measure.length
  const through = Math.min(
    1,
    ticksPlayed(measure, position) / ticksPlayed(measure, end),
  )
  return {
    part: 0,
    staff: 0,
    measure: measure.measure,
    voice: 0,
    tick: through * measureTicks(meta.time),
  }
}

// The notes of one event, with the part and the measure it is in and the
// clef of its staff there.
export type NoteGroup = {
  part: number
  clef: Clef
  measure: number
  notes: Note[]
}

// The notes sounding now while the score plays, as the score writes
// them, each event's notes together.
export function soundingEvents(): NoteGroup[] | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const { score } = getEditor()
  const events = new Map<string, NoteGroup>()
  for (const note of performance.notes) {
    if (note.start > position || position >= note.start + note.length) continue
    const { part, staff, measure, voice, event } = note.source
    const staffMeasure = score.parts[part]?.staves[staff]?.measures[measure]
    if (!staffMeasure) continue
    const written = staffMeasure.voices[voice]?.events[event]?.notes ?? []
    const key = `${part}:${staff}:${measure}:${voice}:${event}`
    const entry = events.get(key) ?? {
      part,
      clef: staffMeasure.clef,
      measure,
      notes: [],
    }
    entry.notes.push(...written.filter((n) => midiNumber(n) === note.midi))
    events.set(key, entry)
  }
  return [...events.values()]
}

const AUDITION_SECONDS = 1.5
const auditions = new Player()

// Plays a few notes together once, to hear a chord from the chord panel.
export function audition(notes: Pitch[], instrument: Instrument): void {
  auditions.load({
    notes: notes.map((note) => ({
      start: 0,
      length: AUDITION_SECONDS,
      midi: midiNumber(note),
      instrument,
      source: { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
    })),
    measures: [],
    length: AUDITION_SECONDS,
  })
  void auditions.play(0)
}
