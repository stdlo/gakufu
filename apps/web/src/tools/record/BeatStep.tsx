import {
  beatAtTime,
  tappedBeats,
  timeOfBeat,
  withBeatAt,
  withFirstAt,
  withTimesAsMany,
  type BeatMap,
} from '@gakufu/tools'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons.tsx'
import { useToolKeys } from '../useToolKeys.ts'
import type { StepProps } from './steps.ts'
import { Overview, Timeline } from './Timeline.tsx'
import { beatsInMeasure, beatsOf, tempoOf } from './writing.ts'

const NONE: ReadonlySet<number> = new Set()
const NUDGE_SECONDS = 0.01
const ZOOM = 1.5

// Where the beats are, once the notes are right.
export function BeatStep({ opened, work, player, view }: StepProps) {
  const { worked, change } = work
  const { notes, time } = worked
  const map = useMemo(() => beatsOf(worked), [worked])
  const [chosen, setChosen] = useState<number>()
  const taps = useRef<number[]>([])
  const [isTapping, setTapping] = useState(false)

  // Beats that were only guessed are not set by a change that moved none.
  function put(beats: BeatMap) {
    if (beats !== map) change({ beats })
  }

  function follow() {
    player.stop()
    player.moveLine(0)
    taps.current = []
    setTapping(true)
    player.toggle()
  }

  function tap() {
    if (player.isPlaying) taps.current.push(player.line())
  }

  const endTapping = useEffectEvent(() => {
    setTapping(false)
    const tapped = tappedBeats(taps.current, notes)
    if (tapped) put(tapped)
  })
  const { isPlaying } = player
  const hasPlayed = useRef(false)
  useEffect(() => {
    if (isTapping && hasPlayed.current && !isPlaying) endTapping()
    hasPlayed.current = isPlaying
  }, [isTapping, isPlaying])

  function walk(by: 1 | -1) {
    const from = chosen ?? Math.round(beatAtTime(map, player.line())) - by
    const at = timeOfBeat(map, from + by)
    if (at < 0 || at > view.seconds) return
    setChosen(from + by)
    view.show(at)
  }

  function nudge(seconds: number) {
    if (chosen === undefined) return
    put(withBeatAt(map, chosen, timeOfBeat(map, chosen) + seconds))
  }

  function makeFirst() {
    if (chosen === undefined) return
    put(withFirstAt(map, timeOfBeat(map, chosen)))
    setChosen(0)
  }

  useToolKeys(
    isTapping
      ? { ' ': player.toggle, t: tap, escape: player.toggle }
      : {
          ' ': player.toggle,
          t: follow,
          arrowleft: () => walk(-1),
          arrowright: () => walk(1),
          'Alt+arrowleft': () => nudge(-NUDGE_SECONDS),
          'Alt+arrowright': () => nudge(NUDGE_SECONDS),
          1: makeFirst,
          u: work.undo,
          'Shift+u': work.redo,
          'Ctrl+z': work.undo,
          'Ctrl+Shift+z': work.redo,
          'Ctrl+y': work.redo,
          escape: () => setChosen(undefined),
          '+': () => view.zoom(ZOOM),
          '=': () => view.zoom(ZOOM),
          '-': () => view.zoom(1 / ZOOM),
        },
  )

  return (
    <>
      <Timeline
        label="The beats over the notes"
        view={view}
        peaks={opened.peaks}
        notes={notes}
        selected={NONE}
        beats={{ map, count: beatsInMeasure(time), isSet: true, chosen }}
        isPicking={false}
        line={player.line}
        isPlaying={isPlaying}
        onSelect={() => undefined}
        onNotes={() => undefined}
        onAdd={() => undefined}
        onBeats={put}
        onBeatChosen={setChosen}
        onLine={player.moveLine}
        onPitch={() => undefined}
      />
      <Overview
        view={view}
        peaks={opened.peaks}
        notes={notes}
        line={player.line}
        isPlaying={isPlaying}
      />
      {isTapping ? (
        // A tap is when the finger comes down, not when it is lifted.
        <button className="large take-tap" onPointerDown={tap}>
          Tap each beat
        </button>
      ) : (
        <>
          <div className="take-said">
            <p role="status">
              {tempoOf(worked, map)} beats a minute
              {chosen !== undefined && `, beat ${chosen + 1} chosen`}
            </p>
            <div className="segmented" role="group" aria-label="Zoom">
              <button aria-label="Zoom out" onClick={() => view.zoom(1 / ZOOM)}>
                −
              </button>
              <button aria-label="Zoom in" onClick={() => view.zoom(ZOOM)}>
                +
              </button>
            </div>
          </div>
          <div className="take-edits" role="group" aria-label="Set the beat">
            <button
              aria-keyshortcuts="U"
              aria-description="Undo (U)"
              disabled={!work.canUndo}
              onClick={work.undo}
            >
              <Icon name="undo" />
              <span>Undo</span>
            </button>
            <button
              aria-keyshortcuts="T"
              aria-description="Tap each beat (T)"
              onClick={follow}
            >
              <Icon name="metronome" />
              <span>Tap along</span>
            </button>
            <button
              aria-keyshortcuts="1"
              aria-description="Start a measure here (1)"
              disabled={chosen === undefined || chosen === 0}
              onClick={makeFirst}
            >
              <span className="beat-first">1</span>
              <span>Start here</span>
            </button>
            <button
              aria-description="Half as many beats"
              onClick={() => put(withTimesAsMany(map, 0.5))}
            >
              <span className="beat-first">÷2</span>
              <span>Half</span>
            </button>
            <button
              aria-description="Twice as many beats"
              onClick={() => put(withTimesAsMany(map, 2))}
            >
              <span className="beat-first">×2</span>
              <span>Double</span>
            </button>
            <button
              aria-description="Guess the beat again"
              onClick={() => {
                const { beats: _, ...rest } = worked
                work.replace(rest)
              }}
            >
              <Icon name="search" />
              <span>Guess</span>
            </button>
          </div>
        </>
      )}
    </>
  )
}
