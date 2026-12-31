// How much of the server a person uses, in one line, and for an admin the
// way to everyone else's and to the features being tried.

import { roomAt, type Room } from '@gakufu/place'
import { useEffect, useState } from 'react'
import { Opener } from '../Popover.tsx'
import { loadKept } from './identity.ts'
import { scoresUse, usedOf } from './roomWords.ts'

export function RoomLine(props: { address: string }) {
  const { address } = props
  const [room, setRoom] = useState<Room>()
  useEffect(() => {
    async function ask() {
      const kept = await loadKept()
      if (kept?.address === address) setRoom(await roomAt(address, kept))
    }
    // A server that doesn't say, or isn't reached, leaves the line out: how
    // syncing stands is said over it.
    ask().catch(() => undefined)
  }, [address])

  if (!room) return null
  const ofScores = scoresUse(room.scores)
  return (
    <>
      <p>You use {usedOf(room.used, room.limit)}.</p>
      {ofScores && <p>{ofScores}</p>}
      {room.isAdmin && (
        <>
          <Opener popover="people">People</Opener>
          <Opener popover="features">Beta features</Opener>
        </>
      )}
    </>
  )
}
