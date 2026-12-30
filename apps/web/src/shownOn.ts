// Which instruments the fingering is shown on, and for which staff of the
// score each is.

import {
  STANDARD_GUITAR_TUNING,
  type Instrument,
  type Part,
  type Score,
} from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useMemo } from 'react'
import { useAlsoOn } from './alsoOn.ts'
import { partAtSelection } from './editor.ts'
import { useEditor } from './store.ts'

const SOPRANO_BAROQUE: Recorder = { size: 'soprano', system: 'baroque' }

export type ShownOn = {
  instrument: Instrument
  part: number
  staff: number
  // Whether the part is for the instrument, or for another, whose notes it is
  // asked to play.
  isOwn: boolean
}

// The instruments the score is written for, that of one part first.
export function ownInstruments(score: Score, first = 0): Instrument[] {
  const instruments = score.parts.map(({ instrument }) => instrument)
  return [...new Set([...instruments.slice(first), ...instruments])]
}

// The score's own instruments, that of the staff the cursor is on first, and
// then those asked for besides. Each is for the staff the cursor is on, or
// where that is another's, for the first part of its own.
export function useShownOn(): ShownOn[] {
  const score = useEditor((editor) => editor.score)
  const watched = useEditor(partAtSelection)
  const watchedStaff = useEditor(
    ({ selection, cursor }) => selection?.head.staff ?? cursor.staff,
  )
  const alsoOn = useAlsoOn(score.id)
  const own = ownInstruments(score, watched)
  const here = { part: watched, staff: watchedStaff }
  return [
    ...own.map((instrument) =>
      score.parts[watched]?.instrument === instrument
        ? { instrument, ...here, isOwn: true }
        : {
            instrument,
            part: score.parts.findIndex((p) => p.instrument === instrument),
            staff: 0,
            isOwn: true,
          },
    ),
    ...alsoOn
      .filter((instrument) => !own.includes(instrument))
      .map((instrument) => ({ instrument, ...here, isOwn: false })),
  ]
}

export function useGuitarOf(part: Part | undefined): Guitar {
  return useMemo(
    () => ({
      tuning: part?.tuning ?? STANDARD_GUITAR_TUNING,
      capo: part?.capo ?? 0,
    }),
    [part],
  )
}

export function recorderOf(part: Part | undefined): Recorder {
  return part?.recorder ?? SOPRANO_BAROQUE
}
