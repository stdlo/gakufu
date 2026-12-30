// The words written at the selected note, and the rehearsal mark over the
// first selected measure.

import {
  eventAt,
  JUMP_WORDS,
  LONGEST_TEXT,
  measureMetaAt,
  partAt,
  readTempoWords,
  setMeasureMeta,
  setWords,
  spelledMark,
  type Side,
  type SpelledMark,
} from '@gakufu/core'
import { apply, refuse, selected, selectedSpan, type Editor } from './editor.ts'
import type { Told } from './pointer.ts'

// The words the first selected event has on a side, to be typed over.
export function wordsAt(editor: Editor, side: Side): string {
  const [first] = selected(editor)
  const event = first && eventAt(editor.score, first)
  const isOnSide = (event?.wordsBelow === true) === (side === 'below')
  return isOnSide ? (event?.words ?? '') : ''
}

// Why words that spell a mark are not written, and what writes the mark: a
// line that is typed, or a button.
function markSpelled(words: string, spelled: SpelledMark): Told {
  const writes = (what: string, typed: string, button = typed): Told => ({
    keys: `“${words}” is ${what}. “:${typed}” writes it.`,
    touch: `“${words}” is ${what}. “${button}” writes it.`,
  })
  switch (spelled.mark) {
    case 'dynamic':
      return writes('a dynamic', words)
    case 'pedal':
      return {
        keys: `“${words}” is a pedal mark. Shift+P in Normal writes it.`,
        touch: `“${words}” is a pedal mark. “Pedal” in Normal writes it.`,
      }
    case 'octaveLine':
      return writes('an octave line', spelled.kind)
    case 'octaveLineEnd':
      return writes('the end of an octave line', '8va')
    case 'jump': {
      const { jump, fine } = spelled.said
      const sign = fine ? 'Fine' : 'To Coda'
      return writes('a jump', jump ? JUMP_WORDS[jump] : sign)
    }
    case 'tempo':
      return writes('a tempo mark', `tempo ${words}`, 'Tempo words')
  }
}

// Writes what is typed at the first selected event, over the staff or under
// it, in place of any words it has. With nothing typed its words go. Words
// that are another way to write a mark are refused, since a player would
// take them for the mark and they would not be played. Words about speed
// that give none, as "slow vibrato", are only words.
export function words(editor: Editor, answer: string, side: Side): Editor {
  const [first] = selected(editor)
  if (!first) return refuse(editor, 'Words go at a note or a rest.')
  const typed = answer.trim().replaceAll(/\s+/g, ' ')
  if (typed.length > LONGEST_TEXT.words) {
    return refuse(editor, 'Words at a note are one short line.')
  }
  if (typed === '' && eventAt(editor.score, first).words === undefined) {
    return refuse(editor, 'No words are at this note.')
  }
  const spelled = spelledMark(typed)
  const isMark = spelled?.mark !== 'tempo' || readTempoWords(typed)
  if (
    spelled?.mark === 'pedal' &&
    partAt(editor.score, first.part).instrument !== 'piano'
  ) {
    return refuse(editor, `“${typed}” is a pedal mark. Only a piano has one.`)
  }
  if (spelled && isMark) return refuse(editor, markSpelled(typed, spelled))
  return apply(editor, (score) => setWords(score, first, typed, side))
}

export function rehearsalAt(editor: Editor): string {
  const { first } = selectedSpan(editor)
  return measureMetaAt(editor.score, first).rehearsal ?? ''
}

// Puts what is typed over the start of the first selected measure as its
// rehearsal mark. With nothing typed the mark goes.
export function rehearsal(editor: Editor, answer: string): Editor {
  const { first } = selectedSpan(editor)
  const typed = answer.trim().replaceAll(/\s+/g, ' ')
  if (typed.length > LONGEST_TEXT.rehearsal) {
    return refuse(editor, 'A rehearsal mark is a letter, a number, or a name.')
  }
  if (typed === '' && rehearsalAt(editor) === '') {
    return refuse(editor, 'This measure has no rehearsal mark.')
  }
  return apply(editor, (score) =>
    setMeasureMeta(score, first, {
      rehearsal: typed === '' ? undefined : typed,
    }),
  )
}
