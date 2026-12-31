import { Player, turnOn } from '@gakufu/playback'
import type { Instrument, PerformedNote, PlayedNote } from '@gakufu/core'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { reasonFor } from '../../playInRefusal.ts'
import type { Sound } from './hearing.ts'

// What is played of a take: what was recorded, the notes heard in it, or both.
export type Heard = 'recording' | 'notes' | 'both'

// The recording starts this long after it is given to the audio clock, so that
// none of its start is late.
const AHEAD_SECONDS = 0.05
const TRIED_SECONDS = 0.4
// Beside the notes a recording is a little softer, so that each is heard.
const BESIDE_NOTES = 0.6

function performed(
  { midi, start, end }: PlayedNote,
  instrument: Instrument,
): PerformedNote {
  const source = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
  return { start, length: end - start, midi, instrument, source }
}

export type TakePlayer = {
  isPlaying: boolean
  problem: string | undefined
  // What is heard now, or where it goes on from, in seconds.
  line: () => number
  moveLine: (time: number) => void
  toggle: () => void
  stop: () => void
  // Sounds one pitch, to hear what a note is moved to.
  sound: (midi: number) => void
}

// Plays a take from the line. The notes keep the time, and the recording is
// started beside them on the same clock.
export function useTakePlayer(take: {
  sound: Sound | undefined
  notes: PlayedNote[]
  instrument: Instrument
  seconds: number
  heard: Heard
}): TakePlayer {
  const { sound, notes, instrument, seconds, heard } = take
  const [player] = useState(() => new Player())
  const [tried] = useState(() => new Player())
  const [isPlaying, setPlaying] = useState(false)
  const [problem, setProblem] = useState<string>()
  const resting = useRef(0)
  const going = useRef<AbortController>(undefined)
  const latest = useRef(take)
  useEffect(() => {
    latest.current = take
  })

  // How long after the audio clock has it a sound is heard.
  const latency = useRef(0)
  const line = useCallback(
    () =>
      player.isPlaying
        ? Math.max(0, player.position - latency.current)
        : resting.current,
    [player],
  )

  const stop = useCallback(() => {
    if (player.isPlaying) resting.current = player.position
    going.current?.abort()
    player.stop()
    setPlaying(false)
  }, [player])

  const play = useCallback(
    async (from: number) => {
      going.current?.abort()
      const now = latest.current
      const played = now.heard === 'recording' ? [] : now.notes
      player.load({
        notes: played.map((note) => performed(note, now.instrument)),
        measures: [],
        pedals: [],
        length: now.seconds,
      })
      const over = new AbortController()
      going.current = over
      try {
        // A player with nothing to play before it starts at its first note,
        // which is later than the recording does.
        await player.play(Math.max(from, Number.MIN_VALUE))
        const { context, master } = await turnOn()
        latency.current = context.outputLatency || 0
        if (over.signal.aborted || !now.sound || now.heard === 'notes') return
        const { samples, rate } = now.sound
        const buffer = new AudioBuffer({
          length: samples.length,
          sampleRate: rate,
        })
        buffer.copyToChannel(samples, 0)
        const gain = now.heard === 'both' ? BESIDE_NOTES : 1
        const level = new GainNode(context, { gain })
        const source = new AudioBufferSourceNode(context, { buffer })
        source.connect(level).connect(master)
        const at = player.position + AHEAD_SECONDS
        source.start(context.currentTime + AHEAD_SECONDS, at)
        over.signal.addEventListener('abort', () => {
          source.stop()
          level.disconnect()
        })
      } catch (error) {
        // One that was ended meanwhile is no longer waited for.
        if (!over.signal.aborted) throw error
      }
    },
    [player],
  )

  const refuse = useCallback(
    (error: unknown) => {
      stop()
      setProblem(reasonFor(error))
    },
    [stop],
  )

  // It has come to the end, and the next press plays from the start.
  useEffect(
    () =>
      player.onPlayingChange(() => {
        if (player.isPlaying || going.current?.signal.aborted) return
        going.current?.abort()
        resting.current = 0
        setPlaying(false)
      }),
    [player],
  )

  // What is changed while it plays is heard from there on.
  const goOn = useEffectEvent(() => {
    if (player.isPlaying) play(player.position).catch(refuse)
  })
  useEffect(() => goOn(), [notes, instrument, seconds, sound, heard])

  useEffect(
    () => () => {
      going.current?.abort()
      player.stop()
      tried.stop()
    },
    [player, tried],
  )

  return {
    isPlaying,
    problem,
    line,
    moveLine: useCallback(
      (time) => {
        resting.current = time
        if (player.isPlaying) play(time).catch(refuse)
      },
      [player, play, refuse],
    ),
    toggle: () => {
      if (player.isPlaying) {
        stop()
        return
      }
      setPlaying(true)
      setProblem(undefined)
      play(resting.current >= seconds ? 0 : resting.current).catch(refuse)
    },
    stop,
    sound: (midi) => {
      const note = { midi, start: 0, end: TRIED_SECONDS }
      tried.load({
        notes: [performed(note, instrument)],
        measures: [],
        pedals: [],
        length: TRIED_SECONDS,
      })
      // A sound that can't be turned on is told of where the take is played.
      tried.play(0).catch(() => undefined)
    },
  }
}
