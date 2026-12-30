import { loadSongs } from '../lazy.ts'
import { ON_THIS_DEVICE } from '../book/inWords.ts'
import { PlainRow, useRowActions, type RowProps } from '../PlainRow.tsx'

async function duplicate(id: string): Promise<string> {
  const { duplicateSong } = await loadSongs()
  return duplicateSong(id)
}

// One song of the library, which its row says it is, and whose.
export function SongRow(props: RowProps) {
  const { listed, hasPlace } = props
  const { duplicating, deleting, said } = useRowActions(props, duplicate)
  const artist = listed.song?.artist
  return (
    <PlainRow
      listed={listed}
      standing={hasPlace && ` · ${ON_THIS_DEVICE}`}
      kind={artist ? `Song by ${artist}` : 'Song'}
      items={[duplicating, deleting]}
    >
      {said}
    </PlainRow>
  )
}
