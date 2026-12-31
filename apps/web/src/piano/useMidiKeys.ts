import { useEffect, useRef, useState } from 'react'
import { refuse } from '../editor.ts'
import { isUnderTools } from '../leaving.ts'
import {
  followInstruments,
  hasMidi,
  isMidiAllowed,
  type MidiInstrument,
} from '../midiInput.ts'
import { NO_INSTRUMENT, NO_MIDI, reasonFor } from '../playInRefusal.ts'
import { usePlayIn } from '../playInState.ts'
import { update } from '../store.ts'
import type { WindowSetting } from '../WindowMenu.tsx'
import { lift, strike } from './hand.ts'

function say(why: string): void {
  update((editor) => refuse(editor, why))
}

// Has the keys of a MIDI keyboard play the piano while its window is shown, and
// gives the setting that asks the browser for them. Once the user has let the
// site use MIDI it needs no asking. Playing in hears the instrument by itself
// while it is on.
export function useMidiKeys(): WindowSetting {
  const [isAllowed, setAllowed] = useState(false)
  const [instruments, setInstruments] = useState<MidiInstrument[]>([])
  const isPlayingIn = usePlayIn().phase !== 'idle'
  // Whether what came of asking the browser is still to be said.
  const isAsking = useRef(false)

  useEffect(() => {
    void isMidiAllowed().then((allowed) => allowed && setAllowed(true))
  }, [])

  useEffect(() => {
    if (!isAllowed || isPlayingIn) return
    const following = new AbortController()
    followInstruments(
      {
        key: ({ midi, isDown, time }) => {
          if (!isDown) lift(midi, time)
          // What is played for the tuner to hear is not for the score.
          else if (!isUnderTools()) strike(midi, time)
        },
        instruments: (connected) => {
          setInstruments(connected)
          const [first] = connected
          if (isAsking.current) {
            say(first ? `${first.name} plays the piano now.` : NO_INSTRUMENT)
          }
          isAsking.current = false
        },
      },
      following.signal,
    ).catch((error: unknown) => {
      setAllowed(false)
      say(reasonFor(error))
    })
    return () => following.abort()
  }, [isAllowed, isPlayingIn])

  const [first] = instruments
  return {
    label: first?.name ?? 'Connect MIDI keyboard',
    icon: 'midi',
    ...(first && { isOn: true }),
    run: () => {
      if (!hasMidi()) say(NO_MIDI)
      else if (isAllowed && !first) say(NO_INSTRUMENT)
      else if (!isAllowed) {
        isAsking.current = true
        setAllowed(true)
      }
    },
  }
}
