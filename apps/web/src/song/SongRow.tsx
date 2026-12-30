import { loadSongs } from '../lazy.ts'
import { KeptMark } from '../Place.tsx'
import { PlainRow, useRowActions, type RowProps } from '../PlainRow.tsx'
import { loadSong } from './songs.ts'

async function duplicate(id: string): Promise<string> {
  const [songs, stored] = await Promise.all([loadSongs(), loadSong(id)])
  if (!stored) throw new Error('It is no longer in the library.')
  return songs.duplicateSong(stored.song)
}

// One song of the library, which its row says it is, and whose.
export function SongRow(props: RowProps) {
  const { listed, isKept } = props
  const { duplicating, deleting, said } = useRowActions(props, duplicate)
  const artist = listed.song?.artist
  return (
    <PlainRow
      listed={listed}
      kind={artist ? `Song by ${artist}` : 'Song'}
      standing={isKept && <KeptMark />}
      items={[duplicating, deleting]}
    >
      {said}
    </PlainRow>
  )
}
