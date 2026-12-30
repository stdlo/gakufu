import { loadSongs } from '../lazy.ts'
import { RowOnDevice, useRowActions, type RowProps } from '../RowOnDevice.tsx'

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
    <RowOnDevice
      listed={listed}
      hasPlace={hasPlace}
      kind={artist ? `Song by ${artist}` : 'Song'}
      items={[duplicating, deleting]}
    >
      {said}
    </RowOnDevice>
  )
}
