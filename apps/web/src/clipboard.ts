// Copying, cutting, and pasting.

import {
  allRemoved,
  copiedOctaveLines,
  cursorAt,
  dropMarksOfAnother,
  durationTicks,
  eventAt,
  eventAtCursor,
  measureMetaAt,
  measureTicks,
  partAt,
  restsFor,
  staffMeasureAt,
  tupletGroups,
  unprinted,
  voiceAt,
  voiceTicks,
  withCopiedOctaveLines,
  writeEvents,
  type CopiedOctaveLine,
  type Cursor,
  type Event,
  type EventRef,
  type Instrument,
  type MarksRemoved,
  type MeasureRef,
  type Score,
  type StaffRef,
  type StaffStretch,
} from '@gakufu/core'
import { emptied, selectedByVoice } from './changes.ts'
import { NOTE_GONE, NOTE_GONE_IN_NOTES, removePicked } from './chordNotes.ts'
import {
  commit,
  eventBefore,
  justWritten,
  NORMAL,
  partAtSelection,
  pickedNote,
  placeAfter,
  refuse,
  selected,
  selectedMeasures,
  type CopiedLine,
  type Editor,
} from './editor.ts'
import { attempt, DOES_NOT_FIT, writtenAt } from './entry.ts'
import { NOTE_CHANGING } from './command.ts'
import { keyInWords } from './keyNames.ts'
import { countInWords } from './selection.ts'
import { pressedBy } from './pointer.ts'
import { sayingReplaced } from './restChanges.ts'
import { pitchUpTo } from './writingPlace.ts'

// Copied tuplet notes that are not a whole group, with the rests that
// make them one, since only a whole group can be written where there is
// no tuplet yet.
function withWholeTuplets(events: Event[]): Event[] {
  const whole = [...events]
  for (const group of tupletGroups(events).toReversed()) {
    if (group.complete) continue
    const last = events[group.to - 1]
    if (!last) continue
    const rest: Event = { duration: last.duration, notes: [] }
    const missing =
      group.tuplet.actual - ((group.to - group.from) % group.tuplet.actual)
    whole.splice(group.to, 0, ...Array.from({ length: missing }, () => rest))
  }
  return whole
}

// Where what was copied is pasted: at the cursor in Notes, and elsewhere at the
// start of what is selected, or after it where that was written or pasted last.
function placeToPaste(editor: Editor, isAfter: boolean): Cursor | undefined {
  const { score, mode, cursor, selection } = editor
  if (mode.name === 'notes') return cursor
  const start = selected(editor)[0]
  if (!selection || !start) return undefined
  const { head } = selection
  if (isAfter) return placeAfter(score, head)
  const { staff, voice } = head
  const at = cursorAt(score, start)
  return mode.name === 'measures' ? { ...at, staff, voice } : at
}

// The same, but that whole measures, and all that is pasted in Measures, start
// with a measure: the next one, where they go after what is there.
function pasteStart(editor: Editor): Cursor | undefined {
  const { score, mode, clipboard, selection } = editor
  const isAfter = selection?.by === 'writing'
  const at = placeToPaste(editor, isAfter)
  if (!at || (clipboard.length < 2 && mode.name !== 'measures')) return at
  return isAfter ? nextBarline(score, at) : { ...at, tick: 0 }
}

// The first start of a measure from a place on. In the last measure it is that
// one's end, where writing adds another.
function nextBarline(score: Score, at: Cursor): Cursor {
  if (at.tick === 0) return at
  const { time } = measureMetaAt(score, at.measure)
  return at.measure < score.measures.length - 1
    ? { ...at, measure: at.measure + 1, tick: 0 }
    : { ...at, tick: measureTicks(time) }
}

type Pasted = { score: Score; ends: Cursor[]; removed: MarksRemoved }

// Writes what was copied. A run of one voice goes where the selection or
// the cursor is; several voices go each into its own, and two staves into
// the two staves of a piano part. The octave lines that were over the copied
// notes go over them again; notes copied from under no line are written
// under whatever line is where they land.
export function paste(editor: Editor): Editor {
  const { score, clipboard, copiedFrom } = editor
  const at = pasteStart(editor)
  if (clipboard.length === 0) return refuse(editor, NOTHING_COPIED)
  if (!at) return editor
  const part = partAt(score, at.part)
  const hasTwoStaves = new Set(clipboard.map(({ staff }) => staff)).size > 1
  if (hasTwoStaves && part.staves.length === 1) {
    return refuse(editor, 'Copied two staves. This part has one.')
  }
  const places = clipboard.map(({ staff, voice }) => ({
    ...at,
    staff: hasTwoStaves ? staff : at.staff,
    voice: clipboard.length > 1 ? voice : at.voice,
  }))
  const isSameInstrument = part.instrument === copiedFrom
  const written = attempt(() =>
    clipboard.reduce<Pasted>(
      (before, { events }, index) => {
        const copied = isSameInstrument
          ? events
          : events.map((event) => forAnother(event, part.instrument))
        const place = places[index] ?? at
        const fitting = eventsFitting(before.score, place, copied)
        const after = writeEvents(before.score, place, fitting)
        return {
          score: after.score,
          ends: [...before.ends, after.cursor],
          removed: allRemoved(before.removed, after.removed),
        }
      },
      { score, ends: [], removed: {} },
    ),
  )
  if (!written) return refuse(editor, DOES_NOT_FIT)
  const lined = clipboard.reduce((before, { octaveLines }, index) => {
    const place = places[index] ?? at
    // What goes in at the end of a full measure starts the next.
    const start = writtenAt(written.score, place)
    const { part, staff, measure, tick } = start
      ? cursorAt(written.score, start)
      : place
    const from = { measure, tick }
    return withCopiedOctaveLines(before, { part, staff }, from, octaveLines)
  }, written.score)
  // Of several voices, the first on the staff pasted at goes on. What was pasted
  // is selected, so that it is seen, and what is written or pasted next goes
  // after it, as after a note just written. In Notes only its last is.
  const shown = places.findIndex(({ staff }) => staff === at.staff)
  const cursor = written.ends[shown] ?? at
  const last = eventBefore(lined, cursor)
  const first = writtenAt(lined, places[shown] ?? at)
  const selection = justWritten(last, editor.selection?.ahead)
  const isAllSelected = first && editor.mode.name !== 'notes'
  return sayingPasted(
    sayingReplaced(
      editor,
      commit(editor, lined, {
        cursor,
        selection:
          selection && isAllSelected
            ? { ...selection, anchor: first }
            : selection,
        lastPitch: last ? pitchUpTo(lined, last) : editor.lastPitch,
        carried: undefined,
      }),
      written.removed,
    ),
  )
}

// A finger is told that it has pasted, with Undo beside that.
function sayingPasted(editor: Editor): Editor {
  return pressedBy() === 'touch'
    ? { ...editor, notice: editor.notice ?? 'Pasted.', offer: 'undo' }
    : editor
}

// An event as another instrument's part can have it: a finger's number and
// a place on a neck are for the instrument they were written for, and only
// a piano has a pedal. Its other marks go with it, and one cut in two by
// the copy is removed where the events are written, as any mark missing an
// end is.
function forAnother(event: Event, instrument: Instrument): Event {
  const copied = { ...event, notes: event.notes.map((note) => ({ ...note })) }
  dropMarksOfAnother(copied, instrument)
  return copied
}

// Copied events as they can be written at a place: a tuplet cut short goes
// into a tuplet as it is, and is made whole anywhere else.
function eventsFitting(score: Score, at: Cursor, events: Event[]): Event[] {
  const under = eventAtCursor(score, at)
  return under && eventAt(score, under).duration.tuplet
    ? events
    : withWholeTuplets(events)
}

// A voice of these measures of a staff as copying takes it: whole, with
// unprinted time from where it ends to the barline, so that what follows is
// pasted on its own beat.
function copiedVoice(
  score: Score,
  measures: MeasureRef[],
  voice: number,
): Event[] {
  return measures.flatMap((ref) => {
    const { voices } = staffMeasureAt(score, ref)
    const events = voices[voice]?.events ?? []
    return [...events, ...restsAfter(score, ref, voiceTicks({ events }))]
  })
}

// Unprinted time from where a voice of a measure ends to where the longest
// of its staff does.
function restsAfter(score: Score, ref: MeasureRef, end: number): Event[] {
  const { time } = measureMetaAt(score, ref.measure)
  const { voices } = staffMeasureAt(score, ref)
  const length = Math.max(...voices.map(voiceTicks)) - end
  return restsFor(end, Math.max(0, length), time).map(unprinted)
}

// The events of a voice from one to another as copying takes them: every
// measure but the last to its barline.
function copiedRun(score: Score, from: EventRef, to: EventRef): Event[] {
  const measures = Array.from(
    { length: to.measure - from.measure + 1 },
    (_, index) => ({ ...from, measure: from.measure + index }),
  )
  const before = measures.slice(0, -1)
  const all = [
    ...copiedVoice(score, before, from.voice),
    ...voiceAt(score, to).events.slice(0, to.event + 1),
  ]
  return all.slice(from.event)
}

// The stretch of its staff that an event takes.
function stretchOf(score: Score, ref: EventRef): StaffStretch {
  const { measure, tick } = cursorAt(score, ref)
  const end = tick + durationTicks(eventAt(score, ref).duration)
  return { from: { measure, tick }, to: { measure, tick: end } }
}

// The octave lines over a stretch of the staff copied from.
function linesOver(
  score: Score,
  { part, staff }: StaffRef,
  stretch: StaffStretch,
): CopiedOctaveLine[] {
  const copied = partAt(score, part).staves[staff]
  return copied ? copiedOctaveLines(copied, stretch) : []
}

// What copying takes: the one picked note of a chord, without the marks and
// the words, which are the chord's; the selected run; or of whole measures
// every voice of every selected staff.
function copiedLines(editor: Editor): CopiedLine[] {
  const { score, mode } = editor
  const one = pickedNote(editor)
  if (one) {
    const { duration } = eventAt(score, one.at)
    const note = { ...one.note }
    delete note.tieToNext
    delete note.legato
    const { staff, voice } = one.at
    const events = [{ duration, notes: [note] }]
    const octaveLines = linesOver(score, one.at, stretchOf(score, one.at))
    return [{ staff, voice, events, octaveLines }]
  }
  const refs = selected(editor)
  if (mode.name !== 'measures') {
    const [first] = refs
    const last = refs.at(-1)
    if (!first || !last) return []
    const { staff, voice } = first
    const events = copiedRun(score, first, last)
    const stretch = {
      from: stretchOf(score, first).from,
      to: stretchOf(score, last).to,
    }
    return [
      { staff, voice, events, octaveLines: linesOver(score, first, stretch) },
    ]
  }
  const staves = Map.groupBy(selectedMeasures(editor), ({ staff }) => staff)
  return selectedByVoice(editor).flatMap(([first]) => {
    if (!first) return []
    const { staff, voice } = first
    const measures = staves.get(staff) ?? []
    const last = measures.at(-1)?.measure ?? first.measure
    const stretch = {
      from: { measure: measures[0]?.measure ?? first.measure, tick: 0 },
      to: { measure: last + 1, tick: 0 },
    }
    return [
      {
        staff,
        voice,
        events: copiedVoice(score, measures, voice),
        octaveLines: linesOver(score, first, stretch),
      },
    ]
  })
}

// Why Copy and Cut do nothing with nothing selected, and Paste with nothing
// copied.
export const NOTHING_SELECTED = 'Nothing selected. Select a note first.'
const NOTHING_COPIED = 'Nothing copied. Select notes, then “Copy”.'

export function copyNeeds(editor: Editor): string | undefined {
  return editor.selection ? undefined : NOTHING_SELECTED
}

export function pasteNeeds(editor: Editor): string | undefined {
  return editor.clipboard.length > 0 ? undefined : NOTHING_COPIED
}

// What was taken, in words.
function takenInWords(editor: Editor, did: 'Copied' | 'Cut'): string {
  const { clipboard, score } = editor
  const measures = new Set(
    selectedMeasures(editor).map(({ measure }) => measure),
  ).size
  const one = pickedNote(editor)
  const events = one
    ? clipboard.flatMap((line) => line.events)
    : selected(editor).map((ref) => eventAt(score, ref))
  const what =
    measures > 0
      ? `${measures} ${measures === 1 ? 'measure' : 'measures'}`
      : countInWords(events)
  return `${did} ${what}.`
}

// Says what was taken from an editor and how it is put somewhere else. A finger
// has it in sight until it is, with the button for that.
function sayingTaken(editor: Editor, from: Editor, did: 'Copied' | 'Cut') {
  const says = takenInWords(from, did)
  const { mode } = from
  if (pressedBy() === 'touch') {
    const { name } = mode
    const placed = name === 'measures' ? { name, staves: mode.staves } : NORMAL
    return { ...editor, carried: { says, mode: placed, isPlaced: false } }
  }
  const isHere = NOTE_CHANGING.includes(mode.name)
  const pastes = `${keyInWords('Ctrl+V')} pastes${isHere ? '' : ' in Edit'}.`
  return editor.notice ? editor : refuse(editor, `${says} ${pastes}`)
}

function taken(editor: Editor): Editor {
  return {
    ...editor,
    clipboard: copiedLines(editor),
    copiedFrom: partAt(editor.score, partAtSelection(editor)).instrument,
  }
}

// While viewing, what a finger touched is copied, which may be a whole measure.
export function copy(editor: Editor): Editor {
  const { mode } = editor
  const touched = mode.name === 'view' ? mode.touched : undefined
  const copied = taken({ ...editor, mode: touched ?? mode, notice: undefined })
  return copied.clipboard.length === 0
    ? refuse(editor, NOTHING_SELECTED)
    : sayingTaken({ ...copied, mode }, copied, 'Copied')
}

// Copies, and turns what was copied into rests. While viewing it only
// copies. Like Delete, it takes one picked note alone, and after it not the
// rest of its chord.
export function cut(editor: Editor): Editor {
  if (editor.mode.name === 'view') return copy(editor)
  if (editor.selection?.landed === 'note') {
    const inNotes = editor.mode.name === 'notes'
    return refuse(editor, inNotes ? NOTE_GONE_IN_NOTES : NOTE_GONE)
  }
  const copied = taken(editor)
  if (copied.clipboard.length === 0) return refuse(editor, NOTHING_SELECTED)
  const one = pickedNote(copied)
  const left = one ? removePicked(copied, one) : emptied(copied)
  return sayingTaken(left, copied, 'Cut')
}
