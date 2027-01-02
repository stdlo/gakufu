// The length of the selected notes and of the next one typed.

import {
  cursorAt,
  durationTicks,
  eventAt,
  isRest,
  isSameLength,
  measureNumbers,
  setDuration,
  setDurations,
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
import type { Told } from './pointer.ts'
import { sayingReplaced } from './restChanges.ts'
import { isFreeAt } from './writingPlace.ts'

const TRIPLET = { actual: 3, normal: 2 }

const DOT_IS_FOR_ONE = 'A dot goes on one note. Select one, or set a length.'

// The editor with a length for the next note, which no note's own takes the
// place of until it is used.
function choose(editor: Editor, duration: Duration): Editor {
  return { ...editor, duration, isLengthChosen: true }
}

// Gives the typed length to every selected note when several events are
// selected: each lasts over the rests after it, and where one would run
// into the next note or the barline nothing changes.
function withDurations(
  editor: Editor,
  refs: EventRef[],
  duration: Duration,
): Editor {
  const hasNotes = refs.some((ref) => !isRest(eventAt(editor.score, ref)))
  if (!hasNotes) {
    return choose(
      refuse(editor, 'Only rests here: nothing to change.'),
      duration,
    )
  }
  const lasting = attempt(() => setDurations(editor.score, refs, duration))
  if (!lasting) return refuse(editor, DOES_NOT_FIT)
  if ('runsOnIn' in lasting) {
    return refuse(editor, runsOn(editor, lasting.runsOnIn))
  }
  return sayingReplaced(
    editor,
    {
      ...commitInPlace(editor, lasting.score),
      duration,
      isLengthChosen: false,
    },
    lasting.removed,
  )
}

// What is said of a length that would take the place of a note after it.
function runsOn(editor: Editor, measure: number): Told {
  const number = measureNumbers(editor.score.measures)[measure]
  const where = number === 0 ? 'the pickup' : `measure ${number}`
  return {
    keys: `Doesn’t fit in ${where}.`,
    touch: `No room in ${where}. Delete what comes after first.`,
  }
}

// Whether an event given a length would last into a note after it in its
// voice, past the barline too, which the length would then take the place of.
function wouldTakeNote(
  { score }: Editor,
  ref: EventRef,
  duration: Duration,
): boolean {
  const { tick, ...start } = cursorAt(score, ref)
  const lasts = durationTicks(eventAt(score, ref).duration)
  const end = { ...start, tick: tick + lasts }
  return !isFreeAt(score, end, durationTicks(duration) - lasts)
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
  if (name === 'notes' || !only) return choose(editor, duration)
  // A note of a tuplet keeps its tuplet, as a note typed onto it would.
  const has = eventAt(editor.score, only).duration
  const { tuplet } = has
  const fitted = tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
  // A length it has already is no change, and leaves nothing to undo.
  if (isSameLength(has, fitted)) {
    return {
      ...refuse(editor, 'It has that length already.'),
      duration,
      isLengthChosen: false,
    }
  }
  // An edit keeps the notes after it, for one note as for several.
  if (wouldTakeNote(editor, only, fitted)) {
    return refuse(editor, runsOn(editor, only.measure))
  }
  const lasting = attempt(() => setDuration(editor.score, only, fitted))
  if (!lasting) return refuse(editor, DOES_NOT_FIT)
  return sayingReplaced(
    editor,
    commit(editor, lasting.score, { duration, isLengthChosen: false }),
    lasting.removed,
  )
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
  return choose(
    editor,
    tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  )
}
