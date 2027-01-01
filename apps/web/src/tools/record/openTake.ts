// A kept take, opened to be put right: its sound, its wave, and its notes, which
// are heard first where that is still to be done.

import type { Part } from '@gakufu/core'
import { begun, changed, named, peaksOf, type History } from '@gakufu/tools'
import { useCallback, useEffect, useRef, useState } from 'react'
import { askToKeep } from '../../keeping.ts'
import { IN_ANOTHER_TAB } from '../../playInRefusal.ts'
import { hearNotes, likenessOf } from './hearing.ts'
import { holdTake, type HeldTake } from './heldTake.ts'
import { whyNotRecorded } from './recording.ts'
import type { OpenTake } from './steps.ts'
import {
  instrumentFor,
  keepTake,
  soundOfTake,
  takeOf,
  type Recorded,
  type Take,
  type Worked,
} from './takes.ts'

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
  // Opens here the one that another tab has, where it is that which was asked
  // for or was open. It is closed there.
  takeOver: (() => Promise<boolean>) | undefined
  close: () => void
  // Hears the recording of the one that is open again, as played on something
  // else. Undo goes back to the notes there were.
  hearAgain: (as: Recorded) => Promise<void>
  // Takes a step forward or back in what was done to the one that is open.
  revise: Revise
}

export type Revise = (
  step: (history: History<Worked>) => History<Worked>,
) => void

type ToOpen = {
  kept: Take
  why: string | undefined
  part: Part | undefined
}

export function useOpenTake(): Opening {
  const [opened, setOpened] = useState<OpenTake>()
  const [progress, setProgress] = useState<number>()
  const [said, say] = useState<string>()
  const [elsewhere, setElsewhere] = useState<ToOpen>()
  // Aborted once the take is closed, or is never to be opened.
  const opening = useRef<AbortController>(undefined)
  // What holds it for this tab. It is let go before the next is held, which may
  // be the same one.
  const holding = useRef<Promise<HeldTake | undefined>>(undefined)
  const isGone = useRef(false)

  const close = useCallback(() => {
    opening.current?.abort()
    setOpened(undefined)
    setProgress(undefined)
    setElsewhere(undefined)
    const last = holding.current
    holding.current = undefined
    return last?.then((held) => held?.letGo()).catch(() => undefined)
  }, [])
  useEffect(() => {
    isGone.current = false
    return () => {
      isGone.current = true
      void close()
    }
  }, [close])

  const begin = useCallback(
    async (toOpen: ToOpen, isTakingOver: boolean) => {
      // What was recorded as the tool was left is only kept.
      if (isGone.current) return false
      const { kept, why, part } = toOpen
      // Whatever comes of this one, it is not the one before that is looked at.
      const closed = close()
      const over = new AbortController()
      opening.current = over
      const { signal } = over
      const loseIt = () => {
        if (signal.aborted) return
        void close()
        say(IN_ANOTHER_TAB)
        setElsewhere(toOpen)
      }
      say(why)
      setProgress(0)
      try {
        const asked = Promise.resolve(closed).then(() =>
          holdTake(kept.id, isTakingOver),
        )
        holding.current = asked
        const held = await asked
        if (!held) loseIt()
        if (!held || signal.aborted) return false
        held.lost.addEventListener('abort', loseIt)
        let take = await takeOf(kept.id)
        const samples = await soundOfTake(take.id)
        const sound =
          samples.length > 0 ? { samples, rate: take.rate } : undefined
        const { played } = take
        const isKnown = take.isHeard && take.like !== undefined
        if (!isKnown && sound && played !== 'midi') {
          const [like, heard] = await Promise.all([
            // The notes are there without it.
            take.like ?? likenessOf(sound, signal).catch(() => undefined),
            take.isHeard
              ? undefined
              : hearNotes(sound, played, part, setProgress, signal),
          ])
          const notes = heard ? named(heard) : take.worked.notes
          const worked = { ...take.worked, notes }
          take = { ...take, isHeard: true, like, worked }
          if (heard?.length === 0) say(NOTHING_HEARD)
          // With no room left for its notes they can still be worked on.
          await keepTake(take).catch((error) => say(whyNotRecorded(error)))
        }
        if (signal.aborted) return false
        const peaks = sound
          ? peaksOf(sound.samples, sound.rate)
          : new Float32Array()
        const { lost } = held
        const history = begun(take.worked)
        setOpened({ take, history, lost, sound, peaks, part })
        setProgress(undefined)
        void askToKeep()
        return true
      } catch (error) {
        if (signal.aborted) return false
        void close()
        say(whyNotRecorded(error))
        return false
      }
    },
    [close],
  )

  async function hearAgain(as: Recorded) {
    const signal = opening.current?.signal
    if (!opened?.sound || !signal) return
    const { sound, part } = opened
    say(undefined)
    setProgress(0)
    try {
      const notes = named(await hearNotes(sound, as, part, setProgress, signal))
      // A score's part keeps its own instrument.
      const instrument = part ? {} : { instrument: instrumentFor(as) }
      const heard = { heardAs: as, notes, ...instrument }
      setOpened(
        (now) =>
          now && {
            ...now,
            history: changed(now.history, { ...now.history.now, ...heard }),
          },
      )
      if (notes.length === 0) say(NOTHING_HEARD)
    } catch (error) {
      if (signal.aborted) return
      say(whyNotRecorded(error))
    }
    setProgress(undefined)
  }

  return {
    opened,
    progress,
    said,
    say,
    open: useCallback(
      (kept, why, part) => begin({ kept, why, part }, false),
      [begin],
    ),
    hearAgain,
    takeOver: elsewhere && (() => begin(elsewhere, true)),
    close,
    revise: useCallback(
      (step) =>
        setOpened((now) => now && { ...now, history: step(now.history) }),
      [],
    ),
  }
}
