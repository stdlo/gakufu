// Opening a score in the editor. This file, the editor's screen, and all
// they need, the notation and its fonts among them, are fetched apart from
// the library, which uses none of it.

import type { Score } from '@gakufu/core'
import { loadFonts } from '@gakufu/render'
import type { Stored } from './db.ts'
import { openScore } from './editor.ts'
import { loadMusicXmlWriter, loadSlashChords } from './lazy.ts'
import { setReading } from './modes.ts'
import { keepInStep } from './newer.ts'
import type { Held } from './place.ts'
import { OPEN_SCORE } from './openScore.ts'
import { closePlayback, openPlayback } from './playback.ts'
import { closeSource, openSource } from './source.ts'
import { openEditor, setEditor, setUnkeptEditor } from './store.ts'
import { issuesOf } from './issues.ts'

export { EditorScreen } from './EditorScreen.tsx'

// Makes a stored score the open one, to be read as from a stand or viewed,
// and saved as it changes, until `closing` is aborted. That
// may be before it has opened, and then it never does. Once it is closed,
// `onClosed` is given its last save, which resolves when it has settled.
// `held` is the hold that keeps syncing from replacing the score.
export async function edit(
  stored: Stored,
  isRead: boolean,
  held: Held,
  closing: AbortSignal,
  onClosed: (lastSave: Promise<void>) => void,
): Promise<void> {
  // An export of the score is saved within its tap only if this is here.
  void loadMusicXmlWriter().catch(() => undefined)
  void loadSlashChords().catch(() => undefined)
  // Notation is measured with the music font, so nothing draws before it.
  await loadFonts()
  // Read in a list, its original pages wait until they are asked for.
  await openSource(stored.id, !isRead && issuesOf(stored.score).length > 0)
  if (closing.aborted) return
  openEditor(setReading(openScore(stored.score), isRead))
  openPlayback()
  const stopSaving = keepInStep(stored.id, held, OPEN_SCORE)
  closing.addEventListener('abort', () => {
    closePlayback()
    onClosed(stopSaving())
    closeSource()
    setEditor(undefined)
  })
}

// Makes a score from a link the open one, for viewing, until `closing` is
// aborted. It has no pages, and nothing of it is saved.
export async function view(score: Score, closing: AbortSignal): Promise<void> {
  await loadFonts()
  if (closing.aborted) return
  setUnkeptEditor(openScore(score))
  openPlayback()
  closing.addEventListener('abort', () => {
    closePlayback()
    setEditor(undefined)
  })
}
