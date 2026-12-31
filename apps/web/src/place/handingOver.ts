// Hands this browser's secret over to a new device: leaves it at the place,
// sealed for a code, and waits until the device that was shown the code has
// taken it, or its time is up. A code that is no longer shown is good no longer:
// what was left for it is taken back.

import {
  HANDOVER_LASTS,
  handoverText,
  newHandover,
  PlaceError,
  placeOf,
} from '@gakufu/place'
import encodeQR from 'qr'
import { loadKept } from './identity.ts'

// How often the place is asked whether the secret was taken, in
// milliseconds. It is asked only while the code is on the screen.
const ASK_EVERY = 3000

// A code as it is shown: its letters, and the address of a picture of it,
// which holds the picture itself.
export type ShownCode = { letters: string; picture: string }

// `show` is given the code once it is good. Resolves with how that ended.
export async function handOver(
  show: (code: ShownCode) => void,
  signal: AbortSignal,
): Promise<'taken' | 'over'> {
  const kept = await loadKept()
  if (!kept?.secret) throw new Error('This browser keeps no secret')
  const { code, name, sealed } = await newHandover(kept.secret)
  const place = placeOf(kept.address, kept, signal)
  // Counted from before the place counts, so that no code is shown as good
  // that is not.
  const until = Date.now() + HANDOVER_LASTS * 1000
  // Asked without the signal, which has ended what else is asked. A place that
  // is not reached drops what was left when its time is up.
  const takeBack = () =>
    void placeOf(kept.address, kept)
      .takeBackHandover(name)
      .catch(() => undefined)
  signal.addEventListener('abort', takeBack)
  await place.leaveHandover(name, sealed)
  const drawn = encodeQR(handoverText(kept.address, code), 'svg', { border: 4 })
  show({
    letters: code,
    picture: `data:image/svg+xml,${encodeURIComponent(drawn)}`,
  })
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, ASK_EVERY))
    signal.throwIfAborted()
    try {
      if (await place.isHandoverTaken(name)) {
        signal.removeEventListener('abort', takeBack)
        return 'taken'
      }
    } catch (error) {
      signal.throwIfAborted()
      // Another code has taken the place of this one. What else goes wrong
      // changes nothing of the code, and is asked again.
      if (error instanceof PlaceError && error.reason === 'noHandover') break
    }
  }
  signal.removeEventListener('abort', takeBack)
  return 'over'
}
