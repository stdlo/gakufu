// A kept take, opened to be put right: its sound, its wave, and its notes, which
// are heard first where that is still to be done.

import type { Part } from '@gakufu/core'
import { begun, named, peaksOf, type History } from '@gakufu/tools'
import { useCallback, useEffect, useRef, useState } from 'react'
import { askToKeep } from '../../keeping.ts'
import { hearNotes } from './hearing.ts'
import { whyNotRecorded } from './recording.ts'
import type { OpenTake } from './steps.ts'
import { keepTake, soundOfTake, type Take, type Worked } from './takes.ts'

const NOTHING_HEARD = 'No notes heard. Add them, or record again.'

export type Opening = {
  opened: OpenTake | undefined
  // How much of a recording was heard, from 0 to 1, while it is.
  progress: number | undefined
  // What there is to say of it, in words.
  said: string | undefined
  say: (words: string | undefined) => void
  // Settles with whether it was opened. One that is played for a part of a
  // score is heard by that part. `why` is what is said meanwhile.
  open: (kept: Take, why?: string, part?: Part) => Promise<boolean>
  close: () => void
  // Takes a step forward or back in what was done to the one that is open.
  revise: Revise
}

export type Revise = (
  step: (history: History<Worked>) => History<Worked>,
) => void

export function useOpenTake(): Opening {
  const [opened, setOpened] = useState<OpenTake>()
  const [progress, setProgress] = useState<number>()
  const [said, say] = useState<string>()
  const hearing = useRef<AbortController>(undefined)
  useEffect(() => () => hearing.current?.abort(), [])

  const open = useCallback(async (kept: Take, why?: string, part?: Part) => {
    // Whatever comes of this one, it is not the one before that is looked at.
    setOpened(undefined)
    hearing.current?.abort()
    const over = new AbortController()
    hearing.current = over
    const { signal } = over
    say(why)
    setProgress(0)
    try {
      const samples = await soundOfTake(kept.id)
      const sound =
        samples.length > 0 ? { samples, rate: kept.rate } : undefined
      const { played } = kept
      let take = kept
      if (!kept.isHeard && sound && played !== 'midi') {
        const heard = await hearNotes(sound, played, part, setProgress, signal)
        const notes = named(heard)
        take = { ...kept, isHeard: true, worked: { ...kept.worked, notes } }
        if (notes.length === 0) say(NOTHING_HEARD)
        // With no room left for its notes they can still be worked on.
        await keepTake(take).catch((error) => say(whyNotRecorded(error)))
      }
      if (signal.aborted) return false
      const peaks = sound
        ? peaksOf(sound.samples, sound.rate)
        : new Float32Array()
      setOpened({ take, history: begun(take.worked), sound, peaks })
      setProgress(undefined)
      void askToKeep()
      return true
    } catch (error) {
      if (signal.aborted) return false
      setProgress(undefined)
      say(whyNotRecorded(error))
      return false
    }
  }, [])

  return {
    opened,
    progress,
    said,
    say,
    open,
    close: useCallback(() => setOpened(undefined), []),
    revise: useCallback(
      (step) =>
        setOpened((now) => now && { ...now, history: step(now.history) }),
      [],
    ),
  }
}
