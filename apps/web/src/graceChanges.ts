// The small notes before the selected note, as they are typed: a letter for
// each, with “#”, “b”, or “n” after it where it is not as the key has it, an
// octave's number where it is not the nearest, and “slur” for a slur to the
// note.

import {
  eventAt,
  keyAlter,
  measureMetaAt,
  MOST_GRACE_NOTES,
  nearestOctave,
  setGraceNotes,
  stepInKey,
  STEPS,
  tiedChain,
  type Alter,
  type EventRef,
  type GraceNotes,
  type KeySignature,
  type Pitch,
} from '@gakufu/core'
import type { Answer } from './command.ts'
import { apply, refuse, type Editor } from './editor.ts'
import { gracePicture } from './pictures.ts'

// The accidentals as they are typed.
export const SIGNS: Record<string, Alter> = {
  bb: -2,
  b: -1,
  n: 0,
  '#': 1,
  '##': 2,
}
export const SIGN_OF: Record<Alter, string> = {
  '-2': 'bb',
  '-1': 'b',
  '0': 'n',
  '1': '#',
  '2': '##',
}

const HOW = 'A grace note is a letter, as “d”, “f#”, or “bb4”.'

// One typed note. With no sign it is as the key has it, and with no octave
// the one nearest the note that comes after it.
function pitchTyped(
  typed: string,
  key: KeySignature,
  next: Pitch,
): Pitch | undefined {
  const read = /^([a-g])(##|#|bb|b|n)?(\d)?$/.exec(typed)
  const step = STEPS.find((one) => one.toLowerCase() === read?.[1])
  if (!read || !step) return undefined
  const [, , sign, octave] = read
  const alter = sign === undefined ? keyAlter(key, step) : (SIGNS[sign] ?? 0)
  return octave === undefined
    ? nearestOctave(step, alter, next)
    : { step, alter, octave: Number(octave) }
}

// The event the small notes of the selection go before: the one selected,
// or where it is a later piece of a tied note, the piece that is struck.
function struck(editor: Editor): EventRef | undefined {
  const head = editor.selection?.head
  return head && (tiedChain(editor.score, head)[0] ?? head)
}

// Puts the small notes typed before the selected note: with a stroke through
// the stem, played before the beat, or with none, played on it. With
// nothing typed they are taken off.
export function grace(
  editor: Editor,
  answer: string,
  kind: 'slashed' | 'plain',
): Editor {
  if (editor.mode.name === 'measures') {
    return refuse(editor, {
      keys: 'Grace notes go on one note: select it in Normal.',
      touch: 'Grace notes go on one note: tap its head.',
    })
  }
  const at = struck(editor)
  if (!at) return editor
  const event = eventAt(editor.score, at)
  const top = event.notes.at(-1)
  if (!top) return refuse(editor, 'Grace notes go before a note.')
  const words = answer
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
  const typed = words.filter((word) => word !== 'slur')
  if (typed.length === 0) {
    return event.grace
      ? apply(editor, (score) => setGraceNotes(score, at, undefined))
      : refuse(editor, 'This note has no grace notes.')
  }
  if (typed.length > MOST_GRACE_NOTES) {
    return refuse(
      editor,
      `At most ${MOST_GRACE_NOTES} grace notes before a note.`,
    )
  }
  const { key } = measureMetaAt(editor.score, at.measure)
  // Each is nearest the one after it, and the last nearest the note.
  const pitches: Pitch[] = []
  for (const word of typed.toReversed()) {
    const pitch = pitchTyped(word, key, pitches[0] ?? top)
    if (!pitch) return refuse(editor, HOW)
    pitches.unshift(pitch)
  }
  const written: GraceNotes = {
    pitches,
    ...(kind === 'slashed' && { slashed: true }),
    ...(words.includes('slur') && { slurred: true }),
  }
  return apply(editor, (score) => setGraceNotes(score, at, written))
}

// A note as it is typed, with no sign where it is as the key has it.
function typedAs({ step, alter, octave }: Pitch, key: KeySignature): string {
  const sign = alter === keyAlter(key, step) ? '' : SIGN_OF[alter]
  return `${step.toLowerCase()}${sign}${octave}`
}

// The common small notes, each a number of steps over the note or under it.
const COMMON: [steps: number[], name: string, words: string][] = [
  [[1], 'From a step above', 'one upper'],
  [[-1], 'From a step below', 'one lower'],
  [[-2, -1], 'Two, going up', 'run'],
  [[2, 1], 'Two, going down', 'run'],
  [[-3, -2, -1], 'Three, going up', 'run'],
  [[3, 2, 1], 'Three, going down', 'run'],
]

// What the small notes are shown before where no note is selected.
const MIDDLE_C: Pitch = { step: 'C', alter: 0, octave: 4 }

// The common small notes before the selected note, by the letters that are
// typed for them.
export function graceAnswers(
  editor: Editor,
  kind: 'slashed' | 'plain',
): Answer[] {
  const at = struck(editor)
  const top = (at && eventAt(editor.score, at).notes.at(-1)) ?? MIDDLE_C
  const { key } = measureMetaAt(editor.score, at?.measure ?? 0)
  return COMMON.map(([steps, name, words]) => ({
    answer: steps
      .map((step) => typedAs(stepInKey(top, step, key), key))
      .join(' '),
    name,
    words,
    picture: gracePicture(steps, kind === 'slashed'),
  }))
}

// The small notes before the selected note as they would be typed, when
// they are of this kind.
export function graceTyped(editor: Editor, kind: 'slashed' | 'plain'): string {
  const at = struck(editor)
  const written = at && eventAt(editor.score, at).grace
  if (!at || !written || (written.slashed === true) !== (kind === 'slashed')) {
    return ''
  }
  const { key } = measureMetaAt(editor.score, at.measure)
  const names = written.pitches.map((pitch) => typedAs(pitch, key))
  return [...names, ...(written.slurred ? ['slur'] : [])].join(' ')
}
