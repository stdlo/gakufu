// Slashes in place of the selected notes, one on each beat or one on each
// note of their rhythm, and the way back to rests.

import {
  cursorAt,
  durationTicks,
  eventAt,
  isRest,
  measureNumbers,
  removeSlashes,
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
  selected,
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
  return anchor && head ? { ...after, selection: { anchor, head } } : after
}

// Puts a slash on each beat that the selected notes take, for the player to
// make up the rhythm, or takes the slashes off when they are all there is.
export function slashes(editor: Editor): Editor {
  const refs = selected(editor)
  if (isSlashed(editor)) {
    return withSlashes(editor, removeSlashes(editor.score, refs))
  }
  const slashed = slashBeats(editor.score, refs)
  return 'why' in slashed
    ? refuse(editor, whyNot(editor, slashed))
    : selectedToLastBeat(editor, withSlashes(editor, slashed))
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

// Puts a slash in place of each selected note, in the rhythm they have, or
// takes the slashes off when every one is there. A note cut by a barline is
// one note, so all its pieces go together.
export function rhythmSlashes(editor: Editor): Editor {
  const { score } = editor
  const refs = distinct(
    selected(editor).flatMap((ref) => tiedChain(score, ref)),
  )
  return withSlashes(
    editor,
    isSlashedInRhythm(editor)
      ? removeSlashes(score, playedOf(editor, refs))
      : slashRhythm(score, refs),
  )
}

function playedOf({ score }: Editor, refs: EventRef[]): EventRef[] {
  return refs.filter((ref) => !isRest(eventAt(score, ref)))
}

// Whether slashes on the beat are all that is selected.
export function isSlashed(editor: Editor): boolean {
  const refs = selected(editor)
  return refs.length > 0 && refs.every((ref) => isSlash(editor, ref, 'beat'))
}

// Whether slashes in a rhythm are all that is selected but rests.
export function isSlashedInRhythm(editor: Editor): boolean {
  const played = playedOf(editor, selected(editor))
  return (
    played.length > 0 && played.every((ref) => isSlash(editor, ref, 'rhythm'))
  )
}

function isSlash({ score }: Editor, ref: EventRef, kind: Slash): boolean {
  return eventAt(score, ref).slash === kind
}
