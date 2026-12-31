// Slashes in place of the selected notes, one on each beat or one on each
// note of their rhythm, and the way back to those notes.

import {
  cursorAt,
  durationTicks,
  eventAt,
  isRest,
  measureNumbers,
  slashBeats,
  slashRhythm,
  tiedChain,
  type EventRef,
  type NotSlashed,
  type Slash,
  type Slashed,
  type StayingMark,
} from '@gakufu/core'
import { distinct } from './changes.ts'
import {
  commitInPlace,
  eventAtTick,
  refuse,
  sameEvent,
  selected,
  undo,
  type Editor,
} from './editor.ts'
import { measureList } from './measures.ts'
import type { Told } from './pointer.ts'
import { removedNotice, saying } from './restChanges.ts'

// What a beat has when it has two of a mark.
const TWO_OF: Record<StayingMark, string> = {
  chordSymbol: 'two chord names',
  words: 'words in two places',
  dynamic: 'two dynamics',
  hairpinStart: 'two hairpins',
  pedalStart: 'two pedal marks',
}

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
  if (!anchor || !head || !after.selection) return after
  return { ...after, selection: { ...after.selection, anchor, head } }
}

const NOT_KNOWN = 'Already slashes. Delete makes rests of them.'

type Slashes = {
  // Puts them in place of what is selected.
  put: (editor: Editor) => Editor
  // Whether they are what is selected.
  areAll: (editor: Editor) => boolean
}

const ON_BEATS: Slashes = {
  put: (editor) => {
    const slashed = slashBeats(editor.score, selected(editor))
    return 'why' in slashed
      ? refuse(editor, whyNot(editor, slashed))
      : selectedToLastBeat(editor, withSlashes(editor, slashed))
  },
  areAll: (editor) => {
    const refs = selected(editor)
    return refs.length > 0 && refs.every((ref) => isSlash(editor, ref, 'beat'))
  },
}

const IN_RHYTHM: Slashes = {
  // A note cut by a barline is one note, so all its pieces go together.
  put: (editor) => {
    const { score } = editor
    const refs = distinct(
      selected(editor).flatMap((ref) => tiedChain(score, ref)),
    )
    return withSlashes(editor, slashRhythm(score, refs))
  },
  // The rests among them are none.
  areAll: (editor) => {
    const played = selected(editor).filter(
      (ref) => !isRest(eventAt(editor.score, ref)),
    )
    return (
      played.length > 0 && played.every((ref) => isSlash(editor, ref, 'rhythm'))
    )
  },
}

// The editor as it was before the slashes that are selected, where putting
// just them was the last change. A slash says nothing of what was there, so
// after any other change, or in a score just opened, it can't be known.
function beforePutting(editor: Editor, slashes: Slashes): Editor | undefined {
  if (!slashes.areAll(editor)) return undefined
  const before = undo(editor)
  if (slashes.areAll(before)) return undefined
  const put = selected(slashes.put(before))
  const refs = selected(editor)
  const areThese =
    refs.length === put.length &&
    refs.every((ref, index) => {
      const other = put[index]
      return other !== undefined && sameEvent(ref, other)
    })
  return areThese ? before : undefined
}

function toggled(editor: Editor, slashes: Slashes): Editor {
  const before = beforePutting(editor, slashes)
  if (before) return before
  return slashes.areAll(editor)
    ? refuse(editor, NOT_KNOWN)
    : slashes.put(editor)
}

// Puts a slash on each beat that the selected notes take, for the player to
// make up the rhythm, or gives back the notes that were there.
export function slashes(editor: Editor): Editor {
  return toggled(editor, ON_BEATS)
}

// Puts a slash in place of each selected note, in the rhythm they have, or
// gives back the notes that were there.
export function rhythmSlashes(editor: Editor): Editor {
  return toggled(editor, IN_RHYTHM)
}

// Whether the selected slashes on the beat can be taken off again.
export function isSlashed(editor: Editor): boolean {
  return beforePutting(editor, ON_BEATS) !== undefined
}

// Whether the selected slashes in a rhythm can be taken off again.
export function isSlashedInRhythm(editor: Editor): boolean {
  return beforePutting(editor, IN_RHYTHM) !== undefined
}

function whyNot({ score }: Editor, not: NotSlashed): Told | string {
  if (not.why === 'part of a beat') {
    return 'Slashes go on whole beats. This starts or ends inside one.'
  }
  const where = measureList([not.measure], measureNumbers(score.measures))
  const has = `A beat in ${where} has ${TWO_OF[not.mark]}.`
  return {
    keys: `${has} “rhythm slashes” keeps them.`,
    touch: `${has} “Slashes in this rhythm” keeps them.`,
  }
}

function isSlash({ score }: Editor, ref: EventRef, kind: Slash): boolean {
  return eventAt(score, ref).slash === kind
}
