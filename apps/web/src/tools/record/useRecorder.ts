import { beatAt, Thinner } from '@gakufu/tools'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { fileName } from '../../download.ts'
import { reasonFor } from '../../playInRefusal.ts'
import {
  LONGEST_SECONDS,
  newTake,
  NOT_KEPT,
  startRecording,
  type Recording,
  type RecordingChoices,
} from './recording.ts'
import { soundInFile } from './soundFile.ts'
import { keepSound, type Played, type Take } from './takes.ts'

const NOTHING_PLAYED = 'Nothing was recorded.'
const CUT = 'Only its first five minutes were taken.'
// A light is on for this much of its beat, as a metronome's is.
const LIT_SHARE = 0.6

export type Recorder = {
  phase: 'off' | 'asking' | 'on' | 'reading'
  problem: string | undefined
  // The beat whose light is on, from 0.
  lit: number | undefined
  // Whole seconds so far, below zero while it is counted in.
  seconds: number
  // What goes on now, for drawing its wave.
  recording: () => Recording | undefined
  start: (choices: RecordingChoices) => void
  stop: () => void
  open: (file: File, played: Exclude<Played, 'midi'>) => void
}

// Records a take, or takes one from a file, and hands it on with what there is
// to say about it.
export function useRecorder(
  onTake: (take: Take, said: string | undefined) => void,
): Recorder {
  const [phase, setPhase] = useState<Recorder['phase']>('off')
  const [problem, setProblem] = useState<string>()
  const [lit, setLit] = useState<number>()
  const [seconds, setSeconds] = useState(0)
  const going = useRef<AbortController>(undefined)
  const run = useRef<Recording>(undefined)

  function refuse(error: unknown) {
    setPhase('off')
    // What storage refuses has no more to say than that there is no room.
    const isFull = error instanceof DOMException && error.name.includes('Quota')
    setProblem(isFull ? NOT_KEPT : reasonFor(error))
  }

  async function stop(why?: string) {
    const recording = run.current
    run.current = undefined
    going.current?.abort()
    setPhase('off')
    setLit(undefined)
    setSeconds(0)
    if (!recording) return
    try {
      const take = await recording.finish()
      if (take) onTake(take, why)
      else setProblem(why ?? NOTHING_PLAYED)
    } catch (error) {
      refuse(error)
    }
  }

  async function start(choices: RecordingChoices) {
    const over = new AbortController()
    const { signal } = over
    going.current = over
    setPhase('asking')
    setProblem(undefined)
    try {
      const recording = await startRecording(
        choices,
        (why) => void stop(why),
        signal,
      )
      if (signal.aborted) return
      run.current = recording
      setPhase('on')
    } catch (error) {
      if (signal.aborted) return
      over.abort()
      refuse(error)
    }
  }

  async function open(file: File, played: Exclude<Played, 'midi'>) {
    setPhase('reading')
    setProblem(undefined)
    try {
      const { samples, rate, isCut } = await soundInFile(file, LONGEST_SECONDS)
      const title = fileName(file.name.replace(/\.[^.]*$/, ''))
      const take = {
        ...newTake(played, rate, title),
        seconds: samples.length / rate,
      }
      const lots: Int16Array<ArrayBuffer>[] = []
      const thinner = new Thinner(rate, (lot) => lots.push(lot))
      thinner.hear(samples)
      thinner.end()
      await Promise.all(lots.map((lot, index) => keepSound(take, index, lot)))
      setPhase('off')
      onTake(take, isCut ? CUT : undefined)
    } catch (error) {
      refuse(error)
    }
  }

  const follow = useEffectEvent(() => {
    const recording = run.current
    if (!recording) return
    const { context, led } = recording
    const now = context.currentTime
    const since = led?.downbeat ?? recording.start() ?? now
    setSeconds(Math.floor(now - since))
    if (!led) return
    const { counting, downbeat } = led
    const beat = beatAt(counting, now - downbeat)
    setLit(beat && beat.share < LIT_SHARE ? beat.beat : undefined)
  })
  useEffect(() => {
    if (phase !== 'on') return
    let frame = requestAnimationFrame(function draw() {
      follow()
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [phase])

  // What was recorded when the tool is left is kept, and is heard when it is
  // next opened.
  useEffect(
    () => () => {
      going.current?.abort()
      void run.current?.finish()
    },
    [],
  )

  return {
    phase,
    problem,
    lit,
    seconds,
    recording: () => run.current,
    start: (choices) => void start(choices),
    stop: () => void stop(),
    open: (file, played) => void open(file, played),
  }
}
