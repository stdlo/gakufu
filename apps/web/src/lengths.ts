// The length of the selected notes and of the next one typed.

import {
  eventAt,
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

const TRIPLET = { actual: 3, normal: 2 }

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
  if ('runsOnIn' in score) {
    const number = measureNumbers(editor.score.measures)[score.runsOnIn]
    const where = number === 0 ? 'the pickup' : `measure ${number}`
    return refuse(
      editor,
      `That length doesn’t fit in ${where}: a note there would run into ` +
        'the next note or the barline.',
    )
  }
  return { ...commitInPlace(editor, score), duration }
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
  const { tuplet } = eventAt(editor.score, only).duration
  const fitted = tuplet && !duration.tuplet ? { ...duration, tuplet } : duration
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
  const refs = selected(editor)
  const only = refs.length === 1 ? refs[0] : undefined
  const { base, dots, tuplet } =
    editor.mode.name === 'normal' && only
      ? eventAt(editor.score, only).duration
      : editor.duration
  const next: Duration = { base, dots: dots === 0 ? 1 : 0 }
  const dotted = tuplet ? { ...next, tuplet } : next
  // A dot is for one note: with several selected it is the next typed
  // note's, since their lengths differ.
  return refs.length > 1
    ? { ...editor, duration: dotted }
    : withDuration(editor, dotted)
}

export function toggleTriplet(editor: Editor): Editor {
  const { base, dots, tuplet } = editor.duration
  return {
    ...editor,
    duration: tuplet ? { base, dots } : { base, dots, tuplet: TRIPLET },
  }
}
