import { Click, turnOn, whenStill } from '@gakufu/playback'
import {
  beatAt,
  paced,
  ticksIn,
  type BeatNow,
  type Counting,
} from '@gakufu/tools'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { keepAwake } from '../awake.ts'
import { reasonFor } from '../playInRefusal.ts'
import { useToolSettings } from './toolSettings.ts'

const STOPPED = 'The sound stopped. Press Start.'

// A beat's light is on for this much of the beat, so that it goes out before
// the next where a measure has one beat alone.
const LIT_SHARE = 0.6

// What clicks, and the beats it clicks.
type Run = { click: Click; counting: Counting; context: AudioContext }

export type Metronome = {
  isOn: boolean
  problem: string | undefined
  // The beat of the measure whose light is on, from 0.
  lit: number | undefined
  toggle: () => void
}

function litOf(now: BeatNow | undefined): number | undefined {
  return now && now.share < LIT_SHARE ? now.beat : undefined
}

// Clicks at the pace that is set, and follows it as it is changed. It goes on
// while the page is in the background, and ends when the metronome is left.
export function useMetronome(): Metronome {
  const { tempo, beats, between, clickSound } = useToolSettings()
  const [isOn, setOn] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [lit, setLit] = useState<number>()
  const going = useRef<AbortController>(undefined)
  const run = useRef<Run>(undefined)
  // What is set now, for a start that waits for the sound to come on.
  const set = useRef({ tempo, beats, between, clickSound })

  function stop(why?: string) {
    going.current?.abort()
    run.current = undefined
    setOn(false)
    setLit(undefined)
    setProblem(why)
  }

  async function start() {
    const over = new AbortController()
    const { signal } = over
    going.current = over
    setOn(true)
    setProblem(undefined)
    try {
      const output = await turnOn()
      if (signal.aborted) return
      const { clickSound, ...pace } = set.current
      const counting = { ...pace, from: 0, first: 0 }
      const click = new Click()
      click.start(
        output,
        (from, to) => ticksIn(counting, from, to),
        0,
        signal,
        clickSound,
      )
      run.current = { click, counting, context: output.context }
      whenStill(output, () => stop(STOPPED), signal)
      signal.addEventListener('abort', keepAwake())
    } catch (error) {
      if (signal.aborted) return
      stop()
      setProblem(reasonFor(error))
    }
  }

  useEffect(() => {
    set.current = { tempo, beats, between, clickSound }
    if (!run.current) return
    const { click, counting: before, context } = run.current
    const pace = { tempo, beats, between }
    click.change((now) => {
      const counting = paced(before, pace, now)
      run.current = { click, counting, context }
      return (from, to) => ticksIn(counting, from, to)
    }, clickSound)
  }, [tempo, beats, between, clickSound])

  // The light goes by when a click is heard, which is a little after the
  // audio clock has it.
  const follow = useEffectEvent(() => {
    if (!run.current) return
    const { click, counting, context } = run.current
    const heard = (click.time ?? 0) - (context.outputLatency || 0)
    setLit(litOf(beatAt(counting, heard)))
  })
  useEffect(() => {
    if (!isOn) return
    let frame = requestAnimationFrame(function draw() {
      follow()
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [isOn])

  useEffect(() => () => going.current?.abort(), [])

  return {
    isOn,
    problem,
    lit,
    toggle: () => (isOn ? stop() : void start()),
  }
}
