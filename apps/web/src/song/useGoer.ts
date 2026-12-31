import {
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import { useSettings } from '../settings.ts'
import { letGoSoon, readyAhead } from '../soundsReady.ts'
import { instrumentFor } from './chordShapes.ts'
import { createGoer, type Goer, type Going, type Shown } from './going.ts'
import type { Timbre } from './playing.ts'

// What the chords of a song sound in: the sound chosen for a guitar, or for a
// piano while its shapes are shown.
export function useTimbre(): Timbre {
  const { songShapes, songGuitar, songPiano } = useSettings()
  const on = instrumentFor(songShapes)
  return { on, sound: on === 'piano' ? songPiano : songGuitar }
}

// Has the song on a sheet go by itself when it is asked to, until the sheet is
// left.
export function useGoer(
  sheet: RefObject<HTMLElement | null>,
  { song, timbre, isTextOpen }: Shown,
  say: (notice: string | undefined) => void,
): { goer: Goer; going: Going } {
  const { on, sound } = timbre
  const [goer] = useState(() =>
    createGoer({ song, timbre, isTextOpen }, () => sheet.current, say),
  )
  const going = useSyncExternalStore(goer.onChange, goer.now)
  useEffect(() => {
    goer.show({ song, timbre: { on, sound }, isTextOpen })
  }, [goer, song, on, sound, isTextOpen])
  // The song stops where it is left, and where the tools are opened over it.
  useEffect(() => {
    const stop = () => goer.stop()
    window.addEventListener('hashchange', stop)
    return () => {
      window.removeEventListener('hashchange', stop)
      goer.stop()
      letGoSoon()
    }
  }, [goer])
  useEffect(() => void readyAhead([sound]), [sound])
  return { goer, going }
}
