import {
  stepsInQuarter,
  tempoOf,
  timeOf,
  type Song,
  type StrumPattern,
} from '@gakufu/song'
import { useState } from 'react'
import { Icon } from '../icons.tsx'
import { hush } from './sounding.ts'
import { StrumArrows } from './StrumArrows.tsx'

// Plays a pattern, and tells which of its steps sounds, counted on from round to
// round, and with nothing that it is over.
export type PlayPattern = (
  pattern: StrumPattern,
  onStep: (step: number | undefined) => void,
) => void

// What of the song a pattern is for, and what of it neither the arrows show nor
// the line that has the song's tempo.
function labelOf(pattern: StrumPattern, ofSong: number | undefined): string {
  const { tempo } = pattern
  const steps = stepsInQuarter(pattern)
  return [
    pattern.part || 'Strum',
    ...(tempo && tempo !== ofSong ? [`${tempo} bpm`] : []),
    ...(pattern.triplets
      ? [Number.isInteger(steps) ? `${steps} to a beat` : '3 to 2 beats']
      : []),
  ].join(' · ')
}

// How a song is strummed. A press on a pattern plays it to a click, with the
// step that sounds marked, and another stops it.
export function Strums(props: { song: Song; onPlay: PlayPattern }) {
  const { song, onPlay } = props
  const { strums = [] } = song
  const [heard, setHeard] = useState<{ index: number; step: number }>()
  if (strums.length === 0) return null

  function press(pattern: StrumPattern, index: number) {
    if (heard?.index === index) {
      hush()
      return
    }
    onPlay(pattern, (step) =>
      setHeard((now) => {
        if (step !== undefined) return { index, step }
        // Another one may have been pressed since.
        return now?.index === index ? undefined : now
      }),
    )
  }

  return (
    <ul className="strums" aria-label="Strum patterns">
      {strums.map((pattern, index) => (
        <li key={index}>
          <button
            title="Play the pattern"
            aria-pressed={heard?.index === index}
            onClick={() => press(pattern, index)}
          >
            <span className="detail">
              <Icon name={heard?.index === index ? 'pause' : 'play'} />
              <span className="typed">{labelOf(pattern, tempoOf(song))}</span>
            </span>
            <StrumArrows
              pattern={pattern}
              time={timeOf(song)}
              soundsAt={
                heard?.index === index
                  ? heard.step % pattern.strokes.length
                  : undefined
              }
            />
          </button>
        </li>
      ))}
    </ul>
  )
}
