// The score that is open in the editor, as it is saved and as another device's
// change takes its place.

import type { Score } from '@gakufu/core'
import { loadScore } from './db.ts'
import { saveCopy } from './download.ts'
import type { Open } from './newer.ts'
import { isPlaying } from './playback.ts'
import { isBusy } from './playInState.ts'
import { bringIn, getEditor, holdEditor, onChange } from './store.ts'
import { storedNew, type Stored } from './stored.ts'
import { openText, shownScore } from './verseText.ts'

export const OPEN_SCORE: Open<Score, Stored> = {
  now: () => shownScore(getEditor()),
  onChange,
  toRecord: storedNew,
  saveCopy,
  // Whether the words of the verses are typed, or it is played or played into.
  isBusy: () => openText(getEditor()) !== undefined || isPlaying() || isBusy(),
  hold: holdEditor,
  read: loadScore,
  bringIn: ({ score }) => bringIn(score),
}
