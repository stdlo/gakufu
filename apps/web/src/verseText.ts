// The words of the verses typed as one text, in Lyrics: opened on the
// selected notes or the whole voice, shown on the notes as it is typed, and
// kept as one change. Also what a lyric box does to a whole verse.

import {
  eventAt,
  layVerses,
  LONGEST_TEXT,
  MOST_VERSES,
  readVerses,
  shiftVerse,
  sungNeighbour,
  sungPlaces,
  versesText,
  type EventRef,
  type Score,
  type VerseToken,
} from '@gakufu/core'
import {
  byApp,
  commit,
  refuse,
  sameEvent,
  selected,
  withSelection,
  type Editor,
  type VerseText,
} from './editor.ts'
import { select } from './selection.ts'

// The key that keeps the open text.
export const KEEP_TEXT = 'Ctrl+Enter'

// The verses' text while it is open.
export function openText(editor: Editor): VerseText | undefined {
  return editor.mode.name === 'lyrics' ? editor.mode.text : undefined
}

function isBefore(a: EventRef, b: EventRef): boolean {
  return a.measure < b.measure || (a.measure === b.measure && a.event < b.event)
}

// The first and the last event of the selected notes, or of the selected
// measures in the voice the selection is in, whichever events it stands on
// there. Undefined when only one event is selected.
export function selectedRange(
  editor: Editor,
): { from: EventRef; to: EventRef } | undefined {
  const { mode, selection } = editor
  if (!selection) return undefined
  const { anchor, head } = selection
  if (mode.name === 'measures') {
    const inVoice = selected(editor).filter(
      ({ staff, voice }) => staff === head.staff && voice === head.voice,
    )
    const [from] = inVoice
    const to = inVoice.at(-1)
    return from && to && { from, to }
  }
  if (sameEvent(anchor, head)) return undefined
  return isBefore(head, anchor)
    ? { from: head, to: anchor }
    : { from: anchor, to: head }
}

// Opens the words of the verses as text: those of the selected notes or
// measures when several notes are selected, and else of the whole voice.
export function openVerseText(editor: Editor): Editor {
  const selecting = withSelection(editor)
  const { score, selection, mode } = selecting
  if (!selection) return editor
  const range = selectedRange(selecting)
  const places = sungPlaces(score, selection.head, range)
  if (places.length === 0) {
    return refuse(editor, 'No notes here. Write some first.')
  }
  const was = versesText(score, places)
  const verse = mode.name === 'lyrics' ? mode.verse : 1
  return {
    ...selecting,
    mode: { name: 'lyrics', verse, text: { places, was, now: was } },
    notice: undefined,
  }
}

// Takes what was typed into the open text.
export function typeVerseText(editor: Editor, now: string): Editor {
  const text = openText(editor)
  if (!text || editor.mode.name !== 'lyrics') return editor
  return { ...editor, mode: { ...editor.mode, text: { ...text, now } } }
}

function laid(score: Score, text: VerseText): Score {
  return layVerses(score, text.places, readVerses(text.now))
}

// The last score shown with a text laid on it, so that drawing it again
// asks for the same score and not a new one.
let shown: { score: Score; text: VerseText; laid: Score } | undefined

// The score as it is drawn: with the open text laid on its notes, so that
// what the text will do is seen before it is kept.
export function shownScore(editor: Editor): Score {
  const text = openText(editor)
  if (!text || text.now === text.was) return editor.score
  if (shown?.score !== editor.score || shown.text !== text) {
    shown = { score: editor.score, text, laid: laid(editor.score, text) }
  }
  return shown.laid
}

// What of a text is left out because no file of a score can hold it.
function pastLimits(verses: VerseToken[][]): string | undefined {
  if (verses.length > MOST_VERSES) {
    return `Only the first ${MOST_VERSES} verses are kept.`
  }
  const isLong = verses.some((tokens) =>
    tokens.some(
      (token) =>
        token.kind === 'syllable' && token.text.length > LONGEST_TEXT.lyric,
    ),
  )
  return isLong
    ? `Only ${LONGEST_TEXT.lyric} letters of a syllable are kept.`
    : undefined
}

// Closes the open text and keeps its words, as one change to undo. Text
// left as it was is not a change.
export function keepVerseText(editor: Editor): Editor {
  const text = openText(editor)
  if (!text || editor.mode.name !== 'lyrics') return editor
  const mode = { name: 'lyrics' as const, verse: editor.mode.verse }
  if (text.now === text.was) return { ...editor, mode }
  const kept = commit(editor, laid(editor.score, text), { mode })
  const leftOut = pastLimits(readVerses(text.now))
  return leftOut ? { ...kept, notice: leftOut } : kept
}

// Makes a change of the editor. One that would change the score under an
// open text, or leave Lyrics, is made once the text's words are kept, so
// that they are neither lost nor laid on notes that are no longer there.
export function overText(
  editor: Editor,
  change: (editor: Editor) => Editor,
): Editor {
  const changed = change(editor)
  const isClear =
    !openText(editor) ||
    (changed.score === editor.score && changed.mode.name === 'lyrics')
  return isClear ? changed : change(keepVerseText(editor))
}

// Closes the open text and leaves the words as they were.
export function dropVerseText(editor: Editor): Editor {
  if (editor.mode.name !== 'lyrics') return editor
  return { ...editor, mode: { name: 'lyrics', verse: editor.mode.verse } }
}

function counted(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

// What keeping the open text will do, verse by verse: whether its words
// reach the last note, stop before it, or are more than the notes.
export function fitOf(text: VerseText): { says: string; isOver: boolean } {
  const verses = readVerses(text.now)
  const notes = text.places.length
  if (verses.length === 0) {
    return {
      says: `No words: ${counted(notes, 'note')} to fill.`,
      isOver: false,
    }
  }
  const said = verses.map((tokens, index) => {
    const verse = `Verse ${index + 1}`
    const over = tokens.length - notes
    if (over > 0) {
      const more = counted(over, 'syllable')
      return `${verse}: ${more} too many, left out.`
    }
    if (over === 0) return `${verse} fills all ${counted(notes, 'note')}.`
    return `${verse} stops ${counted(-over, 'note')} before the last.`
  })
  const leftOut = pastLimits(verses)
  if (leftOut) return { says: leftOut, isOver: true }
  return {
    says: said.join(' '),
    isOver: verses.some((tokens) => tokens.length > notes),
  }
}

// Which verse a character of the open text is in, and which place it
// belongs to: that of the last syllable or mark written at or before it.
export function whereAt(
  text: VerseText,
  caret: number,
): { verse: number; place: EventRef | undefined } {
  const verses = readVerses(text.now)
  const found = verses.findLastIndex((tokens) => (tokens[0]?.at ?? 0) <= caret)
  const verse = Math.max(found, 0)
  const index = verses[verse]?.findLastIndex(({ at }) => at <= caret) ?? 0
  return { verse: verse + 1, place: text.places[Math.max(index, 0)] }
}

// Where in the open text the words of a place are written, in a verse: at
// its syllable or mark, or at the verse's end when its words stop before.
export function caretAt(
  text: VerseText,
  place: EventRef,
  verse: number,
): number {
  const index = text.places.findIndex((ref) => sameEvent(ref, place))
  const tokens = readVerses(text.now)[verse - 1]
  if (!tokens || index === -1) return text.now.length
  const token = tokens[index]
  if (token) return token.at
  const next = readVerses(text.now)[verse]?.[0]?.at
  return next === undefined
    ? text.now.length
    : text.now.slice(0, next).trimEnd().length
}

// Moves the words of the verse being typed, from the selected note on, one
// note later or earlier. A note with no word takes the next one when the
// words move earlier, so that it undoes a move later made there. Where no
// word can be, as on a rest, the words after it are moved.
export function moveVerse(editor: Editor, by: 1 | -1): Editor {
  const { mode, selection, score } = editor
  if (mode.name !== 'lyrics' || !selection) return editor
  const { head } = selection
  const hasWord = eventAt(score, head).lyrics?.some(
    (lyric) => lyric.verse === mode.verse,
  )
  const isPlace = sungPlaces(score, head, { from: head, to: head }).length > 0
  const staysHere = by === 1 ? isPlace : hasWord
  const from = staysHere ? head : sungNeighbour(score, head, 1)
  const moved = from ? shiftVerse(score, from, mode.verse, by) : score
  if (moved === score) return refuse(editor, 'No words from here on.')
  if (moved) return commit(editor, moved, {})
  if (by === 1) {
    return refuse(editor, 'The last note has a word. Remove it first.')
  }
  return refuse(
    editor,
    sungNeighbour(score, head, -1)
      ? 'The note before has a word. Remove it first.'
      : 'The words start at the first note.',
  )
}

// Goes to the verse after or before the one being typed. A verse that has
// no words yet starts under the first note that has some, where the verse
// over it starts.
export function changeVerse(editor: Editor, by: 1 | -1): Editor {
  const { mode, selection, score } = editor
  if (mode.name !== 'lyrics') return editor
  if (by === 1 && mode.verse >= MOST_VERSES) {
    return refuse(editor, `${MOST_VERSES} verses at most.`)
  }
  const verse = Math.max(1, mode.verse + by)
  const next: Editor = { ...editor, mode: { name: 'lyrics', verse } }
  if (!selection || verse <= mode.verse) return next
  const places = sungPlaces(score, selection.head)
  const worded = places.filter((ref) => eventAt(score, ref).lyrics)
  const isNew = !worded.some((ref) =>
    eventAt(score, ref).lyrics?.some((lyric) => lyric.verse === verse),
  )
  const [first] = worded
  return isNew && first ? byApp(select(next, first)) : next
}
