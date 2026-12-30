import type { Song } from '@gakufu/song'
import { Transpose } from '../chords/Transpose.tsx'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../Tool.tsx'
import type { Shapes } from './chordShapes.ts'
import type { Going } from './going.ts'

export const SHAPE_NAMES: Record<Shapes, string> = {
  guitar: 'Guitar',
  piano: 'Piano',
  none: 'None',
}

// The size of the words that is so many steps from another, or nothing past the
// largest and the smallest.
function sizeFrom(size: string, steps: number): string | undefined {
  const sizes = CHOICES.songSize
  return sizes[sizes.findIndex((one) => one === size) + steps]
}

export function changeSize(size: string, steps: 1 | -1): void {
  const next = sizeFrom(size, steps)
  if (next) chooseSetting('songSize', next)
}

// How far a song is from the key it was written in, the short way round.
export function transposedBy({ unmoved }: Song): number {
  const up = unmoved?.keyUp ?? 0
  return up > 6 ? up - 12 : up
}

// What is used most while a song is played, always in sight with it: the size of
// its words, its key, what has it go by itself, and whose shapes stand over it.
export function SongTools(props: {
  song: Song
  does: Going['does']
  onTranspose: (semitones: number) => void
  onPlay: () => void
  onScroll: () => void
}) {
  const { song, does, onTranspose } = props
  const isPlaying = does === 'playing'
  const { songSize, songShapes } = useSettings()
  const semitones = transposedBy(song)
  return (
    <div
      className="bar song-tools"
      role="toolbar"
      aria-label="Song tools"
      onPointerDown={keepFocus}
    >
      <div className="sizes" role="group" aria-label="Size">
        <button
          aria-label="Smaller words"
          title="Smaller words"
          disabled={!sizeFrom(songSize, -1)}
          onClick={() => changeSize(songSize, -1)}
        >
          A−
        </button>
        <button
          aria-label="Larger words"
          title="Larger words"
          disabled={!sizeFrom(songSize, 1)}
          onClick={() => changeSize(songSize, 1)}
        >
          A+
        </button>
      </div>
      <Transpose
        semitones={semitones}
        onChange={(to) => onTranspose(to - semitones)}
      />
      <div className="goes" role="group" aria-label="Playing">
        <button
          aria-label={isPlaying ? 'Pause' : 'Play'}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          onClick={props.onPlay}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} />
        </button>
        <button
          title="Scroll by itself (S)"
          aria-pressed={does === 'scrolling'}
          onClick={props.onScroll}
        >
          Scroll
        </button>
      </div>
      <div className="segmented" role="group" aria-label="Chord shapes">
        {CHOICES.songShapes.map((shapes) => (
          <button
            key={shapes}
            aria-pressed={shapes === songShapes}
            onClick={() => chooseSetting('songShapes', shapes)}
          >
            {SHAPE_NAMES[shapes]}
          </button>
        ))}
      </div>
    </div>
  )
}
