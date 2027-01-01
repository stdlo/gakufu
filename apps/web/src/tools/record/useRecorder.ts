import type { TimeSignature } from '@gakufu/core'
import { beatAt, Thinner, type Counting } from '@gakufu/tools'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { fileName } from '../../download.ts'
import { countingOf, metronomeLead, type Beats } from './metronomeLead.ts'
import {
  LONGEST_SECONDS,
  newTake,
  NOTHING_PLAYED,
  startRecording,
  whyNotRecorded,
  type Recording,
} from './recording.ts'
import { soundInFile } from './soundFile.ts'
import { keepWhole, type Played, type Take } from './takes.ts'

const CUT = 'Only its first five minutes were taken.'
// A light is on for this much of its beat, as a metronome's is.
const LIT_SHARE = 0.6

// The time signature of so many beats in a measure. Any others are written as
// four, until somebody says otherwise.
const PRINTED: Record<number, TimeSignature> = {
  2: { beats: 2, beatType: 4 },
  3: { beats: 3, beatType: 4 },
}

export type Recorder = {
  // It is ending until all of the take is kept.
  phase: 'off' | 'asking' | 'on' | 'ending' | 'reading'
  problem: string | undefined
  // The beat whose light is on, from 0.
  lit: number | undefined
  // Whole seconds so far, below zero while it is counted in.
  seconds: number
  // The MIDI note that sounds now, where one is told.
  sounding: number | undefined
  // What goes on now, for drawing its wave.
  recording: () => Recording | undefined
  start: (played: Played, beats: Beats) => void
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
  const [sounding, setSounding] = useState<number>()
  const going = useRef<AbortController>(undefined)
  const run = useRef<Recording>(undefined)
  const counted = useRef<Counting>(undefined)

  function refuse(error: unknown) {
    setPhase('off')
    setProblem(whyNotRecorded(error))
  }

  async function stop(why?: string) {
    const recording = run.current
    run.current = undefined
    going.current?.abort()
    setLit(undefined)
    setSounding(undefined)
    if (!recording) {
      setPhase('off')
      return
    }
    setPhase('ending')
    try {
      const take = await recording.finish()
      setPhase('off')
      if (take) onTake(take, why)
      else setProblem(why ?? NOTHING_PLAYED)
    } catch (error) {
      refuse(error)
    }
  }

  async function start(played: Played, beats: Beats) {
    const over = new AbortController()
    const { signal } = over
    going.current = over
    setPhase('asking')
    setSeconds(0)
    setProblem(undefined)
    const lead = metronomeLead(beats)
    const time = lead && PRINTED[beats.beats]
    const take = newTake(played, time && { time })
    counted.current = lead && countingOf(beats)
    try {
      const recording = await startRecording(
        { take, lead },
        { end: (why) => void stop(why) },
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
        ...newTake(played, { title }, rate),
        seconds: samples.length / rate,
      }
      const lots: Int16Array<ArrayBuffer>[] = []
      const thinner = new Thinner(rate, (lot) => lots.push(lot))
      thinner.hear(samples)
      thinner.end()
      await keepWhole(take, lots)
      setPhase('off')
      onTake(take, isCut ? CUT : undefined)
    } catch (error) {
      refuse(error)
    }
  }

  const follow = useEffectEvent(() => {
    const recording = run.current
    if (!recording) return
    const { output, downbeat } = recording
    const now = output.context.currentTime
    const since = downbeat ?? recording.start() ?? now
    setSeconds(Math.floor(now - since))
    setSounding(recording.sounding())
    if (!counted.current || downbeat === undefined) return
    const beat = beatAt(counted.current, now - downbeat)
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
  useEffect(() => () => going.current?.abort(), [])

  return {
    phase,
    problem,
    lit,
    seconds,
    sounding,
    recording: () => run.current,
    start: (played, beats) => void start(played, beats),
    stop: () => void stop(),
    open: (file, played) => void open(file, played),
  }
}
