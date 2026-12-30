// Slashes in place of the selected notes, one on each beat or one on each
// note of their rhythm, and the way back to rests.

import {
  cursorAt,
  durationTicks,
  eventAt,
  isRest,
  removeSlashes,
  slashBeats,
  slashRhythm,
  tiedChain,
  type EventRef,
  type Slash,
  type Slashed,
} from '@gakufu/core'
import { distinct } from './changes.ts'
import {
  commitInPlace,
  eventAtTick,
  refuse,
  selected,
  type Editor,
} from './editor.ts'
import { removedNotice, saying } from './restChanges.ts'

// The editor with these slashes in it, saying what marks went.
function withSlashes(editor: Editor, { score, removed }: Slashed): Editor {
  return saying(commitInPlace(editor, score), removedNotice(removed))
}

// The editor with a run of notes that is now slashes on the beat selected to
// its last beat, since its last note may have become several of them.
function selectedToLastBeat(before: Editor, after: Editor): Editor {
  const refs = selected(before)
  const [first] = refs
  const last = refs.at(-1)
  if (after.mode.name === 'measures' || !first || !last) return after
  const from = cursorAt(before.score, first)
  const start = cursorAt(before.score, last)
  const length = durationTicks(eventAt(before.score, last).duration)
  const anchor = eventAtTick(after.score, from)
  const head = eventAtTick(after.score, {
    ...start,
    tick: start.tick + length - 1,
  })
  return anchor && head ? { ...after, selection: { anchor, head } } : after
}

// Puts a slash on each beat that the selected notes take, for the player to
// make up the rhythm, or takes the slashes off when they are all there is.
export function slashes(editor: Editor): Editor {
  const refs = selected(editor)
  if (refs.every((ref) => isSlash(editor, ref, 'beat'))) {
    return withSlashes(editor, removeSlashes(editor.score, refs))
  }
  const slashed = slashBeats(editor.score, refs)
  return slashed
    ? selectedToLastBeat(editor, withSlashes(editor, slashed))
    : refuse(editor, 'Slashes go on whole beats: select all of each.')
}

// Puts a slash in place of each selected note, in the rhythm they have, or
// takes the slashes off when every one is there. A note cut by a barline is
// one note, so all its pieces go together.
export function rhythmSlashes(editor: Editor): Editor {
  const { score } = editor
  const refs = distinct(
    selected(editor).flatMap((ref) => tiedChain(score, ref)),
  )
  const played = refs.filter((ref) => !isRest(eventAt(score, ref)))
  const areThere =
    played.length > 0 && played.every((ref) => isSlash(editor, ref, 'rhythm'))
  return withSlashes(
    editor,
    areThere ? removeSlashes(score, played) : slashRhythm(score, refs),
  )
}

function isSlash({ score }: Editor, ref: EventRef, kind: Slash): boolean {
  return eventAt(score, ref).slash === kind
}
