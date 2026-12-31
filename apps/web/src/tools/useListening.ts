import { turnOn, whenStill, type Output } from '@gakufu/playback'
import { Needle, PitchReader, type Shown } from '@gakufu/tools'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { keepAwake } from '../awake.ts'
import { hasMicrophone, openMicrophone } from '../microphone.ts'
import { NO_MICROPHONE, PlayInRefused, reasonFor } from '../playInRefusal.ts'
import { ring, RINGS_SECONDS } from './ringing.ts'

const UNPLUGGED = 'Microphone disconnected. Connect it, then Start.'
const STOPPED = 'The sound stopped. Press Start.'
const NOT_SOUNDED = 'The sound didn’t start. Press the string again.'

// How long a note that was sounded goes on in the room, and in what the
// microphone hands over.
const ROOM_SECONDS = 0.3

export type Listening = {
  phase: 'off' | 'asking' | 'on'
  problem: string | undefined
  // Whether a string's note is sounded, which is not listened to.
  isRinging: boolean
  start: () => void
  stop: () => void
  sound: (hertz: number) => void
  // Forgets what was heard.
  clear: () => void
}

// Hears the pitch of what is played into the microphone, and sounds a note to
// tune by. The microphone is let go when it is stopped, when the page is
// hidden, and when the tuner is left. Nothing that is heard is kept.
export function useListening(
  onShown: (shown: Shown | undefined) => void,
): Listening {
  const [phase, setPhase] = useState<Listening['phase']>('off')
  const [problem, setProblem] = useState<string>()
  const [isRinging, setRinging] = useState(false)
  const listening = useRef<AbortController>(undefined)
  const ringing = useRef<AbortController>(undefined)
  const needle = useRef<Needle>(undefined)
  // What it hears is told to the tuner as it is then, with what is set by then.
  const tell = useRef(onShown)
  useEffect(() => {
    tell.current = onShown
  })

  function clear() {
    needle.current?.clear()
    onShown(undefined)
  }

  function stop(why?: string) {
    listening.current?.abort()
    setPhase('off')
    setProblem(why)
    clear()
  }

  function hush() {
    ringing.current?.abort()
    ringing.current = undefined
    setRinging(false)
  }

  async function start() {
    listening.current?.abort()
    const over = new AbortController()
    const { signal } = over
    listening.current = over
    setPhase('asking')
    setProblem(undefined)
    try {
      if (!hasMicrophone()) throw new PlayInRefused(NO_MICROPHONE)
      // The sound is turned on while the press still counts as the user's, before
      // the browser asks about the microphone.
      await turnOn()
      const { output, hearWith } = await openMicrophone(
        () => stop(UNPLUGGED),
        signal,
      )
      const { context } = output
      const shown = new Needle()
      needle.current = shown
      const reader = new PitchReader(context.sampleRate, (heard) =>
        tell.current(shown.show(heard, context.currentTime)),
      )
      hearWith((samples) => {
        if (!ringing.current) reader.hear(samples)
      })
      whenStill(output, () => stop(STOPPED), signal)
      signal.addEventListener('abort', keepAwake())
      setPhase('on')
    } catch (error) {
      if (signal.aborted) return
      stop()
      setProblem(reasonFor(error))
    }
  }

  async function sound(hertz: number) {
    hush()
    clear()
    const over = new AbortController()
    ringing.current = over
    setRinging(true)
    let output: Output
    try {
      output = await turnOn()
    } catch {
      if (over.signal.aborted) return
      hush()
      setProblem(NOT_SOUNDED)
      return
    }
    if (over.signal.aborted) return
    ring(output, hertz, over.signal)
    setTimeout(
      () => {
        if (!over.signal.aborted) hush()
      },
      (RINGS_SECONDS + ROOM_SECONDS) * 1000,
    )
  }

  const onHidden = useEffectEvent(() => {
    if (document.visibilityState !== 'hidden') return
    hush()
    if (phase !== 'off') stop()
  })
  useEffect(() => {
    const listener = () => onHidden()
    document.addEventListener('visibilitychange', listener)
    return () => {
      document.removeEventListener('visibilitychange', listener)
      listening.current?.abort()
      ringing.current?.abort()
    }
  }, [])

  return {
    phase,
    problem,
    isRinging,
    start: () => void start(),
    stop: () => stop(),
    sound: (hertz) => void sound(hertz),
    clear,
  }
}
