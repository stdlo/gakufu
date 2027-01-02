import type { ImportReport } from '@gakufu/core'
import type { Song, Told } from '@gakufu/song'
import { useState } from 'react'
import { loadSongs } from '../lazy.ts'
import { factsOf } from '../LibraryRow.tsx'
import { pieceItems } from '../pieceItems.ts'
import { PlainRow, useRowActions, type RowProps } from '../PlainRow.tsx'
import { printWhenOpen } from '../print.ts'
import { SharedNote } from '../SharedNote.tsx'
import type { SharedAs } from '../sharing.ts'
import {
  MAKE_SCORE,
  SHARE,
  SONG_COPIES,
  type SongAction,
} from './songActions.ts'
import { loadSong } from './songs.ts'

type Songs = Awaited<ReturnType<typeof loadSongs>>

async function read(id: string): Promise<{ songs: Songs; song: Song }> {
  const [songs, stored] = await Promise.all([loadSongs(), loadSong(id)])
  if (!stored) throw new Error('It is no longer in the library.')
  return { songs, song: stored.song }
}

async function duplicate(id: string): Promise<string> {
  const { songs, song } = await read(id)
  return songs.duplicateSong(song)
}

// One song of the library, which its row says it is, and whose. What came of
// giving it away is said there until something else is done.
export function SongRow(
  props: RowProps & {
    // A score was made of the song, with a report of what it has not.
    onImported: (id: string, report: ImportReport) => void
  },
) {
  const { listed, face, isKept } = props
  const { id } = listed
  const { run, duplicating, selecting, deleting, said } = useRowActions(
    props,
    duplicate,
  )
  // What gives the song away and the song itself, read as the sheet opens: a
  // phone may refuse a file and a link that come later than the tap.
  const [reading, setReading] = useState<ReturnType<typeof read>>()
  const [shared, setShared] = useState<{
    as: SharedAs
    onSaveCopy: () => void
  }>()
  const [told, setTold] = useState<Told[]>([])

  async function give({ does }: SongAction) {
    if (does === 'print') return printWhenOpen(id)
    const { songs, song } = await (reading ?? read(id))
    if (does === 'saveCopy') songs.saveSongCopy(song)
    else if (does === 'makeScore') {
      const { id, report } = await songs.makeSheetMusic(song)
      props.onImported(id, report)
    } else if (does === 'saveChordPro') setTold(songs.saveChordPro(song))
    else {
      const as = await songs.shareSong(song)
      setShared(as && { as, onSaveCopy: () => songs.saveSongCopy(song) })
    }
  }

  const itemOf = (action: SongAction) => ({
    label: action.label,
    picture: action.picture,
    run: () => void run(() => give(action)),
  })

  function makeReady() {
    setShared(undefined)
    setTold([])
    const now = read(id)
    // The item that needs it says why it was not read.
    now.catch(() => undefined)
    setReading(now)
  }

  return (
    <PlainRow
      face={face}
      sign="song"
      facts={factsOf(listed)}
      isKept={isKept}
      items={[
        ...pieceItems({
          share: () => void run(() => give(SHARE)),
          copies: SONG_COPIES.map(itemOf),
          turns: [itemOf(MAKE_SCORE)],
          duplicate: duplicating,
        }),
        selecting,
        deleting,
      ]}
      onOpen={makeReady}
    >
      {said}
      {told.length > 0 && (
        <p className="row-note" role="status">
          Exported. {told.map(({ what }) => `${what}.`).join(' ')}
        </p>
      )}
      {shared && (
        <SharedNote
          shared={shared.as}
          onSaveCopy={shared.onSaveCopy}
          onClose={() => setShared(undefined)}
        />
      )}
    </PlainRow>
  )
}
