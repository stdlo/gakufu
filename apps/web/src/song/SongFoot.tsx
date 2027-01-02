import { FootBar, FootButton } from '../FootBar.tsx'
import type { IconName } from '../icons.tsx'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import type { Shapes } from './chordShapes.ts'
import type { Going } from './going.ts'

// Whose shapes stand over the song, as the button that goes on to the next says it.
const SHAPES: Record<Shapes, [IconName, string]> = {
  guitar: ['guitar', 'Guitar'],
  piano: ['piano', 'Piano'],
  none: ['chord', 'No shapes'],
}

function ShapesButton() {
  const { songShapes } = useSettings()
  const [icon, word] = SHAPES[songShapes]
  const { songShapes: all } = CHOICES
  const next = all[(all.indexOf(songShapes) + 1) % all.length]
  return (
    <FootButton
      icon={icon}
      word={word}
      says="Whose chord shapes are shown"
      onPress={() => next && chooseSetting('songShapes', next)}
    />
  )
}

// What a finger has at the foot of a song, as at that of a score: what has it go
// by itself, whose shapes are shown, the full screen, and at the end the way to
// change it or to be done with that.
export function SongFoot(props: {
  going: Going
  isPicked: boolean
  isEditing: boolean
  onPlay: () => void
  onScroll: () => void
  onFull: () => void
  onWrite: () => void
  onChange: (button: Element) => void
  onDone: () => void
}) {
  const { does, isWaiting } = props.going
  const isPlaying = does === 'playing'
  return (
    <FootBar label="Song">
      <FootButton
        icon={isWaiting ? 'loading' : isPlaying ? 'pause' : 'play'}
        word={isWaiting ? 'Loading' : isPlaying ? 'Pause' : 'Play'}
        onPress={props.onPlay}
      />
      <FootButton
        icon="scroll"
        word="Scroll"
        isPressed={does === 'scrolling'}
        onPress={props.onScroll}
      />
      <ShapesButton />
      <FootButton icon="expand" word="Full screen" onPress={props.onFull} />
      {props.isEditing ? (
        <FootButton icon="check" word="Done" isMain onPress={props.onDone} />
      ) : (
        <FootButton
          icon="pencil"
          word={props.isPicked ? 'Change' : 'Write'}
          isMain
          onPress={props.isPicked ? props.onChange : props.onWrite}
        />
      )}
    </FootBar>
  )
}
