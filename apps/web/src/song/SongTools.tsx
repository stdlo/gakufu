import type { Song } from '@gakufu/song'
import { Transpose } from '../chords/Transpose.tsx'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import type { Shapes } from './chordShapes.ts'
import type { Going } from './going.ts'
import { changeSize, sizeFrom } from './wordSize.ts'

export const SHAPE_NAMES: Record<Shapes, string> = {
  guitar: 'Guitar',
  piano: 'Piano',
  none: 'None',
}

// How far a song is from the key it was written in, the short way round.
export function transposedBy({ unmoved }: Song): number {
  const up = unmoved?.keyUp ?? 0
  return up > 6 ? up - 12 : up
}

// How large the words are, a step down or up.
export function WordSizes() {
  const { songSize } = useSettings()
  return (
    <div className="sizes" role="group" aria-label="Size">
      <button
        aria-label="Smaller words"
        disabled={!sizeFrom(songSize, -1)}
        onClick={() => changeSize(songSize, -1)}
      >
        A−
      </button>
      <button
        aria-label="Larger words"
        disabled={!sizeFrom(songSize, 1)}
        onClick={() => changeSize(songSize, 1)}
      >
        A+
      </button>
    </div>
  )
}

// What a mouse has over a song, for what is used most while it is played: the size of
// its words, its key, what has it go by itself, and whose shapes stand over it.
export function SongTools(props: {
  // How far the song is from the key it was written in.
  semitones: number
  // The key it is in, where it has one.
  named?: string | undefined
  does: Going['does']
  isWaiting: boolean
  onTranspose: (semitones: number) => void
  onPlay: () => void
  onScroll: () => void
}) {
  const { semitones, named, does, isWaiting, onTranspose } = props
  const isPlaying = does === 'playing'
  const starts = isPlaying ? 'Pause' : 'Play'
  const { songShapes } = useSettings()
  return (
    <div
      className="bar song-tools"
      role="toolbar"
      aria-label="Song tools"
      onPointerDown={keepFocus}
    >
      <WordSizes />
      <Transpose
        semitones={semitones}
        named={named}
        onChange={(to) => onTranspose(to - semitones)}
      />
      <div className="goes" role="group" aria-label="Playing">
        <button
          aria-label={isWaiting ? 'Loading' : starts}
          aria-description={`${starts} (Space)`}
          onClick={props.onPlay}
        >
          <Icon name={isWaiting ? 'loading' : isPlaying ? 'pause' : 'play'} />
        </button>
        <button
          aria-description="Scroll by itself (S)"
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
