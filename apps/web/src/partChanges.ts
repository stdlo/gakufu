// Changing what a part is written for: its instrument, and which recorder.

import {
  setInstrument,
  setRecorderSize,
  setRecorderSystem,
  type Instrument,
  type Part,
} from '@gakufu/core'
import {
  commit,
  display,
  partAtSelection,
  refuse,
  single,
  type Editor,
} from './editor.ts'
import { INSTRUMENT_REFUSALS, rangeNotice } from './instrument.ts'

// Changes the instrument the part at the selection is written for.
export function changeInstrument(
  editor: Editor,
  instrument: Instrument,
): Editor {
  const part = partAtSelection(editor)
  const score = setInstrument(editor.score, part, instrument)
  if (typeof score === 'string') {
    return refuse(editor, INSTRUMENT_REFUSALS[score])
  }
  const changed = score.parts[part]
  if (score === editor.score || !changed) return editor
  // A piano part made a one-staff part has lost the staff the cursor and
  // the selection may have been on: both go to the staff that is left,
  // at the same measure.
  const { cursor, selection } = editor
  const head = selection?.head
  const outOfRange = rangeNotice(changed)
  const lostStaff = (staff: number) => changed.staves[staff] === undefined
  const upper = { staff: 0, voice: 0 }
  return {
    ...commit(editor, score, {
      cursor: lostStaff(cursor.staff)
        ? { ...cursor, ...upper, tick: 0 }
        : cursor,
      selection:
        head && lostStaff(head.staff)
          ? single({ ...head, ...upper, event: 0 })
          : selection,
    }),
    ...movedOctave,
    notice: outOfRange && `Now a ${instrument} part. ${outOfRange}`,
  }
}

// The notes have moved an octave: the one typed last no longer says
// where the next goes, and copied notes would be pasted an octave off.
const movedOctave = {
  lastPitch: undefined,
  clipboard: [],
  copiedFrom: undefined,
}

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
  if (!score) return refuse(editor, INSTRUMENT_REFUSALS['clef changes'])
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
