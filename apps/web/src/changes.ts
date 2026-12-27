// Changes to what is already written: pitch, transposing, articulations,
// slurs, deleting, copying, and adding and removing measures.

import {
  alterNotes,
  cursorAt,
  deleteEvents,
  deleteMeasures,
  eventAt,
  eventAtCursor,
  insertMeasures,
  intervalForSemitones,
  measureMetaAt,
  nextEvent,
  previousEvent,
  setInstrument,
  setRecorderSize,
  setRecorderSystem,
  shiftSteps,
  tiedChain,
  toggleArticulation,
  toggleSlur,
  transposeEvents,
  transposeScoreBy,
  type Articulation,
  type EventRef,
  type Instrument,
  type Interval,
  type Part,
  type Score,
} from '@gakufu/core'
import {
  commit,
  display,
  firstEvent,
  hasEvent,
  lastEventOf,
  refuse,
  selected,
  single,
  type Editor,
} from './editor.ts'
import { INSTRUMENT_REFUSALS, rangeNotice } from './instrument.ts'

const OCTAVE: Interval = { steps: 7, semitones: 12 }

function editSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  const refs = selected(editor)
  if (refs.length === 0) return editor
  const score = edit(editor.score, refs)
  const head = editor.selection?.head
  const lastPitch = head ? eventAt(score, head).notes.at(-1) : undefined
  return commit(editor, score, {
    lastPitch: lastPitch ?? editor.lastPitch,
  })
}

// Changes the pitch of the selected notes, and of the pieces each is
// tied into, so a note cut by a barline moves whole.
function repitchSelected(
  editor: Editor,
  edit: (score: Score, refs: EventRef[]) => Score,
): Editor {
  return editSelected(editor, (score, refs) => {
    const seen = new Set<string>()
    const all = refs
      .flatMap((ref) => tiedChain(score, ref))
      .filter((ref) => {
        const key = `${ref.measure}:${ref.event}`
        return !seen.has(key) && seen.add(key)
      })
    return edit(score, all)
  })
}

export function pitchSteps(editor: Editor, steps: number): Editor {
  return repitchSelected(editor, (score, refs) =>
    shiftSteps(score, refs, steps),
  )
}

export function pitchOctave(editor: Editor, by: 1 | -1): Editor {
  const interval = {
    steps: OCTAVE.steps * by,
    semitones: OCTAVE.semitones * by,
  }
  return repitchSelected(editor, (score, refs) =>
    transposeEvents(score, refs, interval),
  )
}

// Sharpens or flattens the selected notes by a semitone, keeping each on
// its staff line.
export function pitchAlter(editor: Editor, by: 1 | -1): Editor {
  return repitchSelected(editor, (score, refs) => alterNotes(score, refs, by))
}

// Moves the selection by semitones when it covers more than one event,
// and the whole score, key signatures included, when it doesn't.
export function transpose(editor: Editor, semitones: number): Editor {
  const refs = selected(editor)
  if (refs.length <= 1) {
    return commit(editor, transposeScoreBy(editor.score, semitones), {})
  }
  const key = measureMetaAt(editor.score, refs[0]?.measure ?? 0).key
  const interval = intervalForSemitones(semitones, key)
  return commit(editor, transposeEvents(editor.score, refs, interval), {})
}

export function articulate(editor: Editor, articulation: Articulation): Editor {
  return editSelected(editor, (score, refs) =>
    toggleArticulation(score, refs, articulation),
  )
}

// Slurs the selection from its first event to its last; a single
// selected event is slurred to the one after it.
export function slur(editor: Editor): Editor {
  const refs = selected(editor)
  const first = refs[0]
  const last =
    refs.length > 1 ? refs.at(-1) : first && nextEvent(editor.score, first)
  if (!first || !last) return editor
  return commit(editor, toggleSlur(editor.score, first, last), {})
}

// Turns the selection into rests. In entry mode it takes back the event
// before the cursor instead, and the cursor returns to it.
export function remove(editor: Editor): Editor {
  if (editor.mode === 'entry') {
    const at = eventAtCursor(editor.score, editor.cursor)
    const before = at
      ? previousEvent(editor.score, at)
      : lastEventOf(editor.score, editor.cursor)
    if (!before) return editor
    return commit(editor, deleteEvents(editor.score, [before]), {
      cursor: cursorAt(editor.score, before),
      selection: single(before),
    })
  }
  return editSelected(editor, deleteEvents)
}

export function copy(editor: Editor): Editor {
  return {
    ...editor,
    clipboard: selected(editor).map((ref) => eventAt(editor.score, ref)),
  }
}

export function cut(editor: Editor): Editor {
  // Out of entry mode first, where delete takes back the note before the
  // cursor instead of the selection. While viewing it only copies.
  const copied = copy(editor)
  return editor.mode === 'view' ? copied : remove({ ...copied, mode: 'select' })
}

// Adds an empty measure before the selected one, or after it.
export function addMeasure(editor: Editor, where: 'before' | 'after'): Editor {
  const measure = editor.selection?.head.measure ?? 0
  const at = where === 'before' ? measure : measure + 1
  const score = insertMeasures(editor.score, at, 1)
  const head = editor.selection?.head
  return commit(editor, score, {
    selection:
      head && where === 'before'
        ? single({ ...head, measure: head.measure + 1 })
        : editor.selection,
  })
}

// Removes the measures the selection touches.
export function removeMeasures(editor: Editor): Editor {
  const refs = selected(editor)
  const first = refs[0]
  if (!first) return editor
  const last = refs.at(-1)?.measure ?? first.measure
  const score = deleteMeasures(
    editor.score,
    first.measure,
    last - first.measure + 1,
  )
  const { part, staff } = first
  const measure = Math.min(first.measure, score.measures.length - 1)
  const head = { part, staff, measure, voice: 0, event: 0 }
  return commit(editor, score, {
    selection: single(hasEvent(score, head) ? head : firstEvent(score)),
    cursor: { part, staff, measure, voice: 0, tick: 0 },
  })
}

type RecorderOf = NonNullable<Part['recorder']>

// The part the selection is in, or the cursor's when nothing is selected.
function partAtSelection(editor: Editor): number {
  return editor.selection?.head.part ?? editor.cursor.part
}

// Changes the instrument the part at the selection is written for.
export function changeInstrument(
  editor: Editor,
  instrument: Instrument,
): Editor {
  const part = partAtSelection(editor)
  const score = setInstrument(editor.score, part, instrument)
  if (typeof score === 'string') {
    return refuse(editor, INSTRUMENT_REFUSALS[score])
  }
  const changed = score.parts[part]
  if (score === editor.score || !changed) return editor
  // A piano part made a one-staff part has lost the staff the cursor and
  // the selection may have been on: both go to the staff that is left,
  // at the same measure.
  const { cursor, selection } = editor
  const head = selection?.head
  const lostStaff = (staff: number) => changed.staves[staff] === undefined
  const upper = { staff: 0, voice: 0 }
  return {
    ...commit(editor, score, {
      cursor: lostStaff(cursor.staff)
        ? { ...cursor, ...upper, tick: 0 }
        : cursor,
      selection:
        head && lostStaff(head.staff)
          ? single({ ...head, ...upper, event: 0 })
          : selection,
    }),
    ...movedOctave,
    notice: rangeNotice(changed),
  }
}

// The notes have moved an octave: the one typed last no longer says
// where the next goes, and copied notes would be pasted an octave off.
const movedOctave = { lastPitch: undefined, clipboard: [] }

const NOT_A_RECORDER = 'This part is not a recorder part.'

// Changes which recorder the part at the selection is for.
export function changeRecorderSize(
  editor: Editor,
  size: RecorderOf['size'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  const score = setRecorderSize(editor.score, part, size)
  if (!score) return refuse(editor, INSTRUMENT_REFUSALS['clef changes'])
  return { ...commit(editor, score, {}), ...movedOctave }
}

// Changes how the part at the selection is fingered, which is how its
// score is shown and no edit of the music.
export function showRecorderSystem(
  editor: Editor,
  system: RecorderOf['system'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  return display(editor, (score) => setRecorderSystem(score, part, system))
}
