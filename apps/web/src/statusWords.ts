// What the status line says of the state the editor is in: the word in its
// block, the part of a mode that is on, and what follows them.

import { eventAt } from '@gakufu/core'
import { MODE_WORD, pickedNote, type Editor } from './editor.ts'
import { pitchName } from './entry.ts'
import { fingersDetail } from './fingers.ts'
import { measuresDetail } from './measures.ts'
import { isStacking } from './modes.ts'
import { selectingInWords } from './selecting.ts'

export type Status = {
  // The mode's word, or Select while selecting in Normal or Measures.
  word: string
  isSelecting: boolean
  // What of the mode is on, after its word in the block: Stack, Select, or
  // One note.
  part?: string
  // What of the state can differ while it holds, as a label.
  detail?: string
  // What can be done in it, and how it is left, each a sentence.
  does?: string
  ends?: string
}

// Whose words a sentence uses for what is pressed: a keyboard's, or a
// finger's.
export type By = 'keys' | 'touch'

const PICKED_ENDS: Record<By, string> = {
  keys: 'Escape takes the whole chord.',
  touch: '“One note” goes on to the next one down.',
}

// What is said of the one picked note of a chord: its name, and where in
// the chord it is.
function pickedInWords(editor: Editor, by: By): Partial<Status> | undefined {
  const picked = pickedNote(editor)
  if (!picked) return undefined
  const count = eventAt(editor.score, picked.at).notes.length
  const places = new Map([
    [0, `the lowest of ${count}`],
    [count - 1, `the highest of ${count}`],
  ])
  const place =
    places.get(picked.place) ??
    `note ${picked.place + 1} of ${count} from the lowest`
  return {
    part: 'One note',
    detail: `${pitchName(picked.note)}, ${place}`,
    does: 'A step, an accidental, or Delete changes it alone.',
    ends: PICKED_ENDS[by],
  }
}

// What a mode says of itself beside its word.
function modeDetail(editor: Editor): string | undefined {
  const { mode } = editor
  if (isStacking(editor)) return 'notes go into one chord'
  if (mode.name === 'lyrics') return `verse ${mode.verse}`
  if (mode.name === 'fingers') return fingersDetail(editor)
  if (mode.name === 'measures') return measuresDetail(editor)
  return undefined
}

export function statusOf(editor: Editor, by: By): Status {
  const { name } = editor.mode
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
    selecting && 'Select',
    picked?.part,
  ]
  const details = [selecting?.count, modeDetail(editor)]
  return {
    word: MODE_WORD[name],
    isSelecting: false,
    ...(selecting && { does: selecting.does, ends: selecting.ends }),
    ...picked,
    detail:
      picked?.detail ?? (details.filter(Boolean).join(' · ') || undefined),
    part: parts.filter(Boolean).join(' · ') || undefined,
  }
}
