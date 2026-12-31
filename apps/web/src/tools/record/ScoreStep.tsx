import { useDeferredValue, useId, useMemo, useState } from 'react'
import { newId, saveScore } from '../../db.ts'
import { download, fileName } from '../../download.ts'
import { INSTRUMENT_NAMES, INSTRUMENTS } from '../../instrument.ts'
import { MAJOR_KEYS } from '../../musicKeys.ts'
import { tooLongFor } from '../../names.ts'
import { useToolKeys } from '../useToolKeys.ts'
import { MusicPreview } from './MusicPreview.tsx'
import { Problem } from './Problem.tsx'
import { ShortestNote } from './ShortestNote.tsx'
import type { StepProps } from './steps.ts'
import type { Worked } from './takes.ts'
import { fitted, WhatChanged } from './WhatChanged.tsx'
import {
  keyOf,
  midiOf,
  TIMES,
  writtenMusic,
  type WrittenMusic,
} from './writing.ts'

const UNTITLED = 'Untitled'
const NOT_STORED = 'Not saved: '
// A move shorter than this is not heard.
const HEARD_SECONDS = 0.03

// What the written music says otherwise than it was played, in words.
function rounded(music: WrittenMusic): string[] {
  const { moved, isUneven, tempo } = music
  return [
    moved >= HEARD_SECONDS &&
      `Notes moved to the beat by up to ${moved.toFixed(2)} s.`,
    ...fitted(music),
    isUneven && `Written at one speed: ${tempo} beats a minute.`,
  ].filter((line) => line !== false)
}

// The take as music, a moment after what it is made of. Its title is not drawn,
// so a letter of it writes nothing anew.
function useMusic(worked: Worked): WrittenMusic {
  const { notes, beats, pace, time, key, grid, instrument } =
    useDeferredValue(worked)
  return useMemo(() => {
    const untitled = { title: '', notes, beats, pace }
    return writtenMusic({ ...untitled, time, key, grid, instrument }, 'take')
  }, [notes, beats, pace, time, key, grid, instrument])
}

// The take as music: its time, key, and shortest note, and what is made of it.
export function ScoreStep({
  work,
  player,
}: Omit<StepProps, 'view' | 'opened'>) {
  const { worked, change } = work
  const { title, time, instrument } = worked
  const [problem, setProblem] = useState<string>()
  const id = useId()
  const [isMaking, setMaking] = useState(false)
  const music = useMusic(worked)

  async function make() {
    const named = title.trim() || UNTITLED
    const tooLong = tooLongFor('title', named)
    if (tooLong) return setProblem(tooLong)
    const { score } = writtenMusic({ ...worked, title: named }, newId())
    setMaking(true)
    try {
      await saveScore(score)
    } catch (error) {
      setMaking(false)
      const why = error instanceof Error ? error.message : String(error)
      return setProblem(NOT_STORED + why)
    }
    player.stop()
    location.hash = `#/score/${score.id}`
  }

  useToolKeys({
    ' ': player.toggle,
    u: work.undo,
    'Shift+u': work.redo,
    'Ctrl+z': work.undo,
    'Ctrl+Shift+z': work.redo,
    'Ctrl+y': work.redo,
  })

  return (
    <>
      <div className="take-written">
        <label className="field take-title">
          <span>Title</span>
          <input
            value={title}
            placeholder={UNTITLED}
            autoComplete="off"
            onChange={({ target }) => change({ title: target.value })}
          />
        </label>
        <label className="field">
          <span>Time signature</span>
          <select
            value={`${time.beats}/${time.beatType}`}
            onChange={({ target }) => {
              const chosen = TIMES[target.selectedIndex]
              if (chosen) change({ time: chosen })
            }}
          >
            {TIMES.map(({ beats, beatType }) => (
              <option key={`${beats}/${beatType}`}>
                {beats}/{beatType}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Key</span>
          <select
            value={keyOf(worked).fifths}
            onChange={({ target }) =>
              change({ key: { fifths: Number(target.value), mode: 'major' } })
            }
          >
            {MAJOR_KEYS.map((name, index) => (
              <option key={name} value={index - 7}>
                {name} major
              </option>
            ))}
          </select>
        </label>
        <ShortestNote work={work} />
        <div className="field">
          <span id={id}>Instrument</span>
          <div className="segmented" role="group" aria-labelledby={id}>
            {INSTRUMENTS.map((name) => (
              <button
                key={name}
                aria-pressed={name === instrument}
                onClick={() => change({ instrument: name })}
              >
                {INSTRUMENT_NAMES[name]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <MusicPreview score={music.score} />
      <WhatChanged lines={rounded(music)} />
      <Problem>{problem}</Problem>
      <div className="take-go">
        <button
          onClick={() =>
            download(`${fileName(title)}.mid`, midiOf(worked), 'audio/midi')
          }
        >
          Save MIDI
        </button>
        <button
          className="large primary tool-go"
          disabled={isMaking}
          onClick={() => void make()}
        >
          Make a score
        </button>
      </div>
    </>
  )
}
