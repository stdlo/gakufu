// What the status line says of the state the editor is in: the word in its
// block, the part of a mode that is on, and what follows them.

import { eventAt } from '@gakufu/core'
import { MODE_WORD, pickedNote, type Editor } from './editor.ts'
import { pitchName } from './entry.ts'
import { fingersDetail } from './fingers.ts'
import { keyName } from './keyNames.ts'
import { measuresDetail } from './measures.ts'
import { isStacking, isTyping } from './modes.ts'
import type { By, Told } from './pointer.ts'
import { selectingInWords } from './selecting.ts'
import { KEEP_TEXT, openText } from './verseText.ts'

export type Status = {
  // The mode's word, or Select while selecting in Normal or Measures.
  word: string
  isSelecting: boolean
  // What of the mode is on, after its word in the block: Stack, Musical typing,
  // Compare, Select, or One note.
  part?: string
  // What of the state can differ while it holds, as a label.
  detail?: string
  // What can be done in it, and how it is left, each a sentence.
  does?: string
  ends?: string
}

const PICKED_ENDS: Told = {
  keys: 'Esc: the whole chord.',
  touch: 'Tap it again: the whole chord.',
}

const TYPING = {
  does: 'Letters are the piano’s keys.',
  ends: 'Esc ends.',
}

// What is said of the one picked note of a chord: its name, and where in
// the chord it is.
function pickedInWords(editor: Editor, by: By): Partial<Status> | undefined {
  const picked = pickedNote(editor)
  if (!picked) return undefined
  const count = eventAt(editor.score, picked.at).notes.length
  const places = new Map([
    [0, `lowest of ${count}`],
    [count - 1, `highest of ${count}`],
  ])
  const place =
    places.get(picked.place) ??
    `${picked.place + 1} of ${count} from the lowest`
  return {
    part: 'One note',
    detail: `${pitchName(picked.note)}, ${place}`,
    does: 'Pitch, accidental, Delete: this note alone.',
    ends: PICKED_ENDS[by],
  }
}

// What a mode says of itself beside its word.
function modeDetail(editor: Editor): string | undefined {
  const { mode } = editor
  if (isStacking(editor)) return 'notes go into one chord'
  if (mode.name === 'lyrics') return `verse ${mode.verse}`
  if (mode.name === 'fingers') return fingersDetail(editor)
  if (mode.name === 'measures') {
    return `${measuresDetail(editor)} · changes go to the whole measure`
  }
  return undefined
}

export function statusOf(editor: Editor, by: By): Status {
  const { name } = editor.mode
  // The verses' text has the keyboard, so nothing else is said of the mode. A
  // finger has its Keep and Cancel in sight.
  if (openText(editor)) {
    return {
      word: MODE_WORD[name],
      isSelecting: false,
      part: 'As text',
      ...(by === 'keys' && {
        does: `${keyName(KEEP_TEXT)} keeps.`,
        ends: 'Esc cancels.',
      }),
    }
  }
  const selecting = selectingInWords(editor, by)
  // In Normal and Measures selecting is all there is to do with what is
  // selected, so it stands in the mode's place. Any other mode's own keys
  // still do their work, so there it is named as a part of the mode.
  if (selecting && (name === 'normal' || name === 'measures')) {
    const { count, does, ends } = selecting
    return { word: 'Select', isSelecting: true, detail: count, does, ends }
  }
  const picked = pickedInWords(editor, by)
  const parts = [
    isStacking(editor) ? 'Stack' : undefined,
    isTyping(editor) ? 'Musical typing' : undefined,
    editor.comparing === 'on' ? 'Compare' : undefined,
    selecting && 'Select',
    picked?.part,
  ]
  const details = [selecting?.count, modeDetail(editor)]
  return {
    word: MODE_WORD[name],
    isSelecting: false,
    ...(isTyping(editor) && TYPING),
    ...(selecting && { does: selecting.does, ends: selecting.ends }),
    ...picked,
    detail:
      picked?.detail ?? (details.filter(Boolean).join(' · ') || undefined),
    part: parts.filter(Boolean).join(' · ') || undefined,
  }
}
