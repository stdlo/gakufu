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
import { NOTHING_SELECTED } from './clipboard.ts'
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

// Gives every selected note the length that `to` makes of its own, when several
// events are selected: each lasts over the rests after it, and where one would
// run into the next note or the barline nothing changes. The next note typed
// has `duration`.
function withDurations(
  editor: Editor,
  refs: EventRef[],
  to: (from: Duration) => Duration,
  duration: Duration,
): Editor {
  const hasNotes = refs.some((ref) => !isRest(eventAt(editor.score, ref)))
  if (!hasNotes) {
    return choose(
      refuse(editor, 'Only rests here: nothing to change.'),
      duration,
    )
  }
  const lasting = attempt(() => setDurations(editor.score, refs, to))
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
    return withDurations(editor, refs, () => duration, duration)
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

// The lengths that a note goes through as it is made longer or shorter. From an
// eighth up the dotted ones are among them.
const STEPS: Duration[] = [
  { base: '64th', dots: 0 },
  { base: '32nd', dots: 0 },
  { base: '16th', dots: 0 },
  { base: 'eighth', dots: 0 },
  { base: 'eighth', dots: 1 },
  { base: 'quarter', dots: 0 },
  { base: 'quarter', dots: 1 },
  { base: 'half', dots: 0 },
  { base: 'half', dots: 1 },
  { base: 'whole', dots: 0 },
]

// The step after a length, or the one before. A length that is no step itself
// goes to the nearest that is longer, or shorter.
function besideLength(
  { base, dots }: Duration,
  by: 1 | -1,
): Duration | undefined {
  const ticks = durationTicks({ base, dots })
  return by === 1
    ? STEPS.find((step) => durationTicks(step) > ticks)
    : STEPS.findLast((step) => durationTicks(step) < ticks)
}

// The length that the selected note has once it is a step longer, or shorter: of
// several, the first of them, and of rests alone, the first rest.
export function nextLength(editor: Editor, by: 1 | -1): Duration | undefined {
  const events = selected(editor).map((ref) => eventAt(editor.score, ref))
  const first = events.find((event) => !isRest(event)) ?? events[0]
  return first && besideLength(first.duration, by)
}

// Why what is selected is made no longer, or no shorter, where it is not.
export function stepNeeds(editor: Editor, by: 1 | -1): string | undefined {
  if (!editor.selection) return NOTHING_SELECTED
  if (nextLength(editor, by)) return undefined
  return by === 1 ? 'No note here is longer.' : 'No note here is shorter.'
}

// Makes the selected note a step longer, or shorter, and each of several by a
// step of its own.
export function stepLength(editor: Editor, by: 1 | -1): Editor {
  const next = nextLength(editor, by)
  if (!next) return refuse(editor, stepNeeds(editor, by) ?? DOES_NOT_FIT)
  const refs = selected(editor)
  return refs.length > 1
    ? withDurations(
        editor,
        refs,
        (from) => besideLength(from, by) ?? from,
        next,
      )
    : withDuration(editor, next)
}

export function toggleTriplet(editor: Editor): Editor {
  const { base, dots, tuplet } = editor.duration
  return choose(
    editor,
    tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  )
}
