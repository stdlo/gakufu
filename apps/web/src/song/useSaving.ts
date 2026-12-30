import type { Song } from '@gakufu/song'
import { useEffect, useRef, useState } from 'react'
import { saveSong } from './changeSongs.ts'

// Long enough to pass over the letters of a word that is typed.
const SAVE_DELAY = 400

// Stores a song shortly after each change, and at once when the page is hidden
// or goes away, or the song is left. A save that fails is tried again with the
// next change, or when that is asked for. Until then the browser asks before the
// page is closed.
export function useSaving(song: Song): {
  isUnsaved: boolean
  saveAgain: () => void
} {
  const [isUnsaved, setUnsaved] = useState(false)
  const latest = useRef(song)
  const stored = useRef(song)

  function save() {
    const saving = latest.current
    if (saving === stored.current) return
    const before = stored.current
    stored.current = saving
    saveSong(saving).then(
      () => setUnsaved(false),
      () => {
        if (stored.current === saving) stored.current = before
        setUnsaved(true)
      },
    )
  }

  const saver = useRef(save)
  useEffect(() => {
    latest.current = song
    const timer = setTimeout(saver.current, SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [song])

  useEffect(() => {
    const saveNow = saver.current
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') saveNow()
    }
    window.addEventListener('pagehide', saveNow)
    document.addEventListener('visibilitychange', saveHidden)
    return () => {
      window.removeEventListener('pagehide', saveNow)
      document.removeEventListener('visibilitychange', saveHidden)
      saveNow()
    }
  }, [])

  useEffect(() => {
    if (!isUnsaved) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [isUnsaved])

  return { isUnsaved, saveAgain: save }
}
