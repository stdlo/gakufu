// The length of the selected notes and of the next one typed.

import {
  barTicks,
  cursorAt,
  durationTicks,
  eventAt,
  eventStarts,
  measureNumbers,
  setDuration,
  setDurations,
  staffMeasureAt,
  type Duration,
  type DurationBase,
  type EventRef,
} from '@gakufu/core'
import {
  commit,
  commitInPlace,
  refuse,
  selected,
  type Editor,
} from './editor.ts'
import { attempt, DOES_NOT_FIT } from './entry.ts'

const TRIPLET = { actual: 3, normal: 2 }

const DOT_IS_FOR_ONE =
  'A dot goes on one note at a time, since the selected notes may differ ' +
  'in length: select one, or give them all a length.'

// Gives the typed length to every selected note when several events are
// selected: each lasts over the rests after it, and where one would run
// into the next note or the barline nothing changes.
function withDurations(
  editor: Editor,
  refs: EventRef[],
  duration: Duration,
): Editor {
  const hasNotes = refs.some(
    (ref) => eventAt(editor.score, ref).notes.length > 0,
  )
  if (!hasNotes) {
    return {
      ...refuse(editor, 'There are only rests here: no note has a length.'),
      duration,
    }
  }
  const score = attempt(() => setDurations(editor.score, refs, duration))
  if (!score) return refuse(editor, DOES_NOT_FIT)
  if ('runsOnIn' in score) return refuse(editor, runsOn(editor, score.runsOnIn))
  return { ...commitInPlace(editor, score), duration }
}

// What is said of a length that would take the place of a note after it.
function runsOn(editor: Editor, measure: number): string {
  const number = measureNumbers(editor.score.measures)[measure]
  const where = number === 0 ? 'the pickup' : `measure ${number}`
  return (
    `That length doesn’t fit in ${where}: a note there would run into ` +
    'the next note or the barline.'
  )
}

// Whether an event given a length would last into a note after it in its
// voice, past the barline too, which the length would then take the place of.
function wouldTakeNote(
  { score }: Editor,
  ref: EventRef,
  duration: Duration,
): boolean {
  // Where the length ends, counted from the start of each measure it reaches.
  let end = cursorAt(score, ref).tick + durationTicks(duration)
  for (let { measure } = ref; measure < score.measures.length; measure += 1) {
    const at = { ...ref, measure }
    const { events } = staffMeasureAt(score, at).voices[ref.voice] ?? {
      events: [],
    }
    const starts = eventStarts({ events })
    const isAfter = (event: number) =>
      measure > ref.measure || event > ref.event
    const takesNote = events.some(
      ({ notes }, event) =>
        isAfter(event) && notes.length > 0 && (starts[event] ?? 0) < end,
    )
    if (takesNote) return true
    end -= barTicks(score, at)
    if (end <= 0) return false
  }
  return false
}

function isSameLength(a: Duration, b: Duration): boolean {
  return (
    a.base === b.base &&
    a.dots === b.dots &&
    a.tuplet?.actual === b.tuplet?.actual &&
    a.tuplet?.normal === b.tuplet?.normal
  )
}

// Gives the typed length to the selected event when one event is
// selected in Normal, to every selected note when several or whole measures
// are, and to the next typed note either way.
function withDuration(editor: Editor, duration: Duration): Editor {
  const refs = selected(editor)
  const { name } = editor.mode
  const only = refs.length === 1 ? refs[0] : undefined
  if (name === 'measures' || (name !== 'notes' && refs.length > 1)) {
    return withDurations(editor, refs, duration)
  }
  if (name === 'notes' || !only) return { ...editor, duration }
  // A note of a tuplet keeps its tuplet, as a note typed onto it would.
  const has = eventAt(editor.score, only).duration
  const { tuplet } = has
  const fitted = tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
  // A length it has already is no change, and leaves nothing to undo.
  if (isSameLength(has, fitted)) {
    return { ...refuse(editor, 'It has that length already.'), duration }
  }
  // An edit keeps the notes after it, for one note as for several.
  if (wouldTakeNote(editor, only, fitted)) {
    return refuse(editor, runsOn(editor, only.measure))
  }
  const score = attempt(() => setDuration(editor.score, only, fitted))
  return score
    ? commit(editor, score, { duration })
    : refuse(editor, DOES_NOT_FIT)
}

export function setBase(editor: Editor, base: DurationBase): Editor {
  return withDuration(editor, { base, dots: 0 })
}

// Dots the selected event when one is selected outside Notes mode, and
// the next typed note otherwise.
export function toggleDot(editor: Editor): Editor {
  const isNormal = editor.mode.name === 'normal'
  const refs = selected(editor)
  // The lengths of several notes differ, so one dot does not suit them all.
  if (isNormal && refs.length > 1) return refuse(editor, DOT_IS_FOR_ONE)
  const [only] = refs
  const { base, dots, tuplet } =
    isNormal && only ? eventAt(editor.score, only).duration : editor.duration
  const next: Duration = { base, dots: dots === 0 ? 1 : 0 }
  const dotted = tuplet ? { ...next, tuplet } : next
  return withDuration(editor, dotted)
}

export function toggleTriplet(editor: Editor): Editor {
  const { base, dots, tuplet } = editor.duration
  return {
    ...editor,
    duration: tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  }
}
