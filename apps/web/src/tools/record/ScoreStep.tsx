import { TAKE_GRIDS, type TakeGrid } from '@gakufu/core'
import { useDeferredValue, useId, useMemo, useState } from 'react'
import { newId, saveScore } from '../../db.ts'
import { download, fileName } from '../../download.ts'
import { INSTRUMENT_NAMES, INSTRUMENTS } from '../../instrument.ts'
import { MAJOR_KEYS } from '../../musicKeys.ts'
import { tooLongFor } from '../../names.ts'
import { useToolKeys } from '../useToolKeys.ts'
import { MusicPreview } from './MusicPreview.tsx'
import type { StepProps } from './steps.ts'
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

const SHORTEST: Record<TakeGrid, string> = {
  eighth: 'Eighths',
  sixteenth: 'Sixteenths',
  triplet: 'Triplets',
}

// What the written music says otherwise than it was played, in words.
function rounded(music: WrittenMusic): string[] {
  const { moved, missing, octaves, isUneven, tempo } = music
  const many = Math.abs(octaves)
  return [
    moved >= HEARD_SECONDS &&
      `Notes moved to the beat by up to ${moved.toFixed(2)} s.`,
    missing > 0 && `${missing} ${missing === 1 ? 'note' : 'notes'} left out.`,
    octaves !== 0 &&
      `Moved ${octaves > 0 ? 'up' : 'down'} ${many} ${many === 1 ? 'octave' : 'octaves'}.`,
    isUneven && `Written at one speed: ${tempo} beats a minute.`,
  ].filter((line) => line !== false)
}

// The take as music: its time, key, and shortest note, and what is made of it.
export function ScoreStep({
  work,
  player,
}: Omit<StepProps, 'view' | 'opened'>) {
  const { worked, change } = work
  const { title, time, grid, instrument } = worked
  const [problem, setProblem] = useState<string>()
  const id = useId()
  // The fields answer at once, and the music follows.
  const drawn = useDeferredValue(worked)
  const music = useMemo(() => writtenMusic(drawn, 'take'), [drawn])

  async function make() {
    const named = title.trim() || UNTITLED
    const tooLong = tooLongFor('title', named)
    if (tooLong) return setProblem(tooLong)
    const { score } = writtenMusic({ ...worked, title: named }, newId())
    try {
      await saveScore(score)
    } catch (error) {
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
        <label className="field">
          <span>Shortest note</span>
          <select
            value={grid}
            onChange={({ target }) => {
              const chosen = TAKE_GRIDS[target.selectedIndex]
              if (chosen) change({ grid: chosen })
            }}
          >
            {TAKE_GRIDS.map((choice) => (
              <option key={choice} value={choice}>
                {SHORTEST[choice]}
              </option>
            ))}
          </select>
        </label>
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
      <ul className="take-rounded" aria-label="What was changed">
        {rounded(music).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="take-go">
        <button
          onClick={() =>
            download(`${fileName(title)}.mid`, midiOf(worked), 'audio/midi')
          }
        >
          Save MIDI
        </button>
        <button className="large primary tool-go" onClick={() => void make()}>
          Make a score
        </button>
      </div>
    </>
  )
}
