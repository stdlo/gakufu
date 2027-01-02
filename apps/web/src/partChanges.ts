// Changing what a part is written for, its instrument and which recorder, and
// the sound it is played in.

import {
  partAt,
  setInstrument,
  setRecorderSize,
  setRecorderSystem,
  setSound,
  setStaffCount,
  type ImportedSound,
  type Instrument,
  type Part,
  type Sound,
} from '@gakufu/core'
import {
  commit,
  display,
  partAtSelection,
  refuse,
  single,
  type Editor,
} from './editor.ts'
import { rangeNotice } from './instrument.ts'

// Changes the instrument the part at the selection is written for, where all
// of the part goes with it.
export function changeInstrument(
  editor: Editor,
  instrument: Instrument,
): Editor {
  const part = partAtSelection(editor)
  const score = setInstrument(editor.score, part, instrument)
  const changed = score?.parts[part]
  if (!score || score === editor.score || !changed) return editor
  const outOfRange = rangeNotice(changed)
  return {
    ...commit(
      editor,
      score,
      placesOn(editor, (staff) => (changed.staves[staff] ? staff : undefined)),
    ),
    ...movedOctave,
    notice: outOfRange && `Now a ${instrument} part. ${outOfRange}`,
  }
}

// Where the cursor and the selection are once a part has other staves, from
// where each staff of the part now is. What was on a staff the part has no more
// goes to the first one, at the same measure.
function placesOn(
  { cursor, selection }: Editor,
  staffNow: (staff: number) => number | undefined,
): Pick<Editor, 'cursor' | 'selection'> {
  const first = { staff: 0, voice: 0 }
  const cursorStaff = staffNow(cursor.staff)
  const moved = {
    cursor:
      cursorStaff === undefined
        ? { ...cursor, ...first, tick: 0 }
        : { ...cursor, staff: cursorStaff },
  }
  if (!selection) return { ...moved, selection }
  const { anchor, head } = selection
  const staff = staffNow(head.staff)
  return {
    ...moved,
    selection:
      staff === undefined
        ? single({ ...head, ...first, event: 0 }, 'app')
        : {
            ...selection,
            anchor: { ...anchor, staff },
            head: { ...head, staff },
          },
  }
}

// Gives the piano part at the selection one staff or two.
export function changeStaffCount(editor: Editor, count: 1 | 2): Editor {
  const part = partAtSelection(editor)
  const before = partAt(editor.score, part)
  if (before.instrument !== 'piano') {
    return refuse(editor, 'This part is not a piano part.')
  }
  if (before.staves.length === count) {
    return refuse(editor, 'That is how it is already.')
  }
  const score = setStaffCount(editor.score, part, count)
  if (!score) return refuse(editor, 'Both staves have music. Clear one first.')
  const { staves } = partAt(score, part)
  const places = placesOn(editor, (staff) => {
    const now = staves.findIndex((one) => one === before.staves[staff])
    return now < 0 ? undefined : now
  })
  return commit(editor, score, places)
}

// The notes have moved an octave: the one typed last no longer says
// where the next goes, and copied notes would be pasted an octave off.
const movedOctave = {
  lastPitch: undefined,
  clipboard: [],
  copiedFrom: undefined,
  carried: undefined,
}

const CHANGES_CLEF = 'The part changes clef. Give it one clef first.'
const NOT_A_RECORDER = 'This part is not a recorder part.'

type RecorderOf = NonNullable<Part['recorder']>

// Changes which recorder the part at the selection is for.
export function changeRecorderSize(
  editor: Editor,
  size: RecorderOf['size'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  const score = setRecorderSize(editor.score, part, size)
  if (!score) return refuse(editor, CHANGES_CLEF)
  return { ...commit(editor, score, {}), ...movedOctave }
}

// Changes how the part at the selection is fingered, which is how its
// score is shown and no edit of the music.
export function showRecorderSystem(
  editor: Editor,
  system: RecorderOf['system'],
): Editor {
  const part = partAtSelection(editor)
  if (!editor.score.parts[part]?.recorder) {
    return refuse(editor, NOT_A_RECORDER)
  }
  return display(editor, (score) => setRecorderSystem(score, part, system))
}

// Chooses the sound of the part the selection is in. It is how the score
// is played and no edit of the music, so it works while viewing and undo
// doesn't step through it.
export function chooseSound(
  editor: Editor,
  sound: Sound | ImportedSound,
): Editor {
  const part = partAtSelection(editor)
  return display(editor, (score) => setSound(score, part, sound))
}
