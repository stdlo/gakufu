// How much room the person has left at the place, for whoever is about to put
// something large there, or nothing where that can't be said.

import { roomAt } from '@gakufu/place'
import { loadKept } from './identity.ts'

export async function roomLeft(): Promise<number | undefined> {
  const kept = await loadKept()
  const room = kept && (await roomAt(kept.address, kept))
  return room?.hasFiles ? Math.max(0, room.limit - room.used) : undefined
}
