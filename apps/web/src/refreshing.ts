// Brings the app up to date for a person who asks for it: it syncs now, where
// syncing is on, and looks for a newer build, which is offered and never loaded.

import { placeNow, syncThrough, usePlace } from './place.ts'
import {
  FINDING_WORDS,
  isNewerReady,
  lookForNewer,
  NEWER_IS_READY,
  useUpdate,
  type Finding,
} from './updates.ts'

export const REFRESHING = FINDING_WORDS.looking

// How it ended: whether all is well, and that in a few words.
export type Refreshed = { isWell: boolean; says: string }

// How long a person is kept waiting for an answer, in milliseconds. A first sync
// may take minutes and a newer build as long as the network does; both go on.
const ANSWERS_WITHIN = 10_000

export const wait = (time: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, time))

// Whether there is anything to ask: the server, or a newer build where the
// browser keeps the app.
export function useCanRefresh(): boolean {
  const { canLook } = useUpdate()
  const { address } = usePlace()
  return canLook || address !== undefined
}

// What is wrong with syncing, which says what to do in more words than a newer
// build does, comes first. A newer build that is ready says so by itself too.
function outcome(isSynced: boolean, finding: Finding | undefined): Refreshed {
  const { address, standing, says } = placeNow()
  if (address !== undefined) {
    if (!isSynced) return { isWell: false, says: 'Still syncing.' }
    if (standing === 'waiting') {
      return { isWell: false, says: FINDING_WORDS.unanswered }
    }
    if (standing !== 'kept' && says) return { isWell: false, says }
  }
  if (isNewerReady()) return { isWell: true, says: NEWER_IS_READY }
  if (finding !== undefined && finding !== 'newest') {
    return { isWell: false, says: FINDING_WORDS[finding] }
  }
  return { isWell: true, says: 'Up to date.' }
}

export async function refresh(): Promise<Refreshed> {
  if (!navigator.onLine) return { isWell: false, says: FINDING_WORDS.offline }
  let isSynced = false
  let finding: Finding | undefined
  const syncing = syncThrough().then(() => {
    isSynced = true
  })
  const looking = lookForNewer((found) => {
    finding = found
  })
  await Promise.race([Promise.all([syncing, looking]), wait(ANSWERS_WITHIN)])
  return outcome(isSynced, finding)
}
