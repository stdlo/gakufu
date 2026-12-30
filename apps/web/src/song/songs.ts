// Reads the songs in the library. What makes and changes them is in
// `changeSongs.ts`, which is fetched with what shows them.

import { run } from '../db.ts'
import type { StoredSong } from '../stored.ts'

// A song, unless it is deleted.
export async function loadSong(id: string): Promise<StoredSong | undefined> {
  const stored = await run<StoredSong | undefined>(
    'songs',
    'readonly',
    (store) => store.get(id),
  )
  return stored?.deleted === undefined ? stored : undefined
}
