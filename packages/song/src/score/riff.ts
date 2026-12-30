// One riff of a song as a score for guitar, read as any tab is.

import {
  isStringOfTab,
  nameOfKey,
  STANDARD_GUITAR_TUNING,
  withPlainSigns,
} from '@gakufu/core/chordText'
import type { ImportReport, Score } from '@gakufu/core'
import { importGuitarText } from '@gakufu/core/guitarText'
import { chordTones } from '@gakufu/theory'
import { stringNames } from '../key.ts'
import { orSongError } from '../refusals.ts'
import { SongError, type Song } from '../song.ts'

// How many strings the first row of a tab has.
function stringsIn(text: string): number {
  const lines = text
    .split('\n')
    .map((line) => isStringOfTab(withPlainSigns(line)))
  const first = lines.indexOf(true)
  const end = lines.indexOf(false, first)
  return (end === -1 ? lines.length : end) - first
}

// The riff at a line of a section, tuned and with the capo as the song has it.
export function scoreFromRiff(
  song: Song,
  place: { section: number; line: number },
  id: string,
): { score: Score; report: ImportReport } {
  const section = song.sections[place.section]
  const line = section?.lines[place.line]
  if (line?.kind !== 'riff') {
    throw new SongError('No riff of tab at this place of the song.')
  }
  const { capo = 0, key, title, artist } = song
  const { tuning = STANDARD_GUITAR_TUNING } = song
  const isOfAllStrings = stringsIn(line.text) === tuning.length
  const { score, report } = orSongError(() =>
    importGuitarText(line.text, id, chordTones, {
      known: {
        capo,
        key: key && nameOfKey(key),
        tuning: isOfAllStrings ? stringNames(tuning) : undefined,
      },
    }),
  )
  return {
    score: {
      ...score,
      title: [title, section?.name].filter(Boolean).join(': '),
      ...(artist && { composer: artist }),
    },
    report,
  }
}
