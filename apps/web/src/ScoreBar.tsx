import { partAt, type Instrument } from '@gakufu/core'
import { partAtSelection } from './editor.ts'
import { FootBar, FootButton } from './FootBar.tsx'
import type { IconName } from './icons.tsx'
import { INSTRUMENT_NAMES } from './instrument.ts'
import { commandById } from './lookup.ts'
import { usePlaying } from './playback.ts'
import { PlayTool } from './PlayTool.tsx'
import { useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// What opens for an instrument: the keys, or the neck or the holes, which the
// fingering shows.
export function windowFor(instrument: Instrument): {
  id: 'piano' | 'panel'
  icon: IconName
} {
  return instrument === 'piano'
    ? { id: 'piano', icon: 'piano' }
    : { id: 'panel', icon: instrument }
}

// What a finger has at the foot of every score, whether it is read or changed and
// whatever opened it: what plays it, its instrument, the full screen, and at the
// end the way to change it or to be done with that. Every button keeps its place.
export function ScoreBar(props: {
  run: Run
  // Which of the two windows is shown.
  isShown: Record<'piano' | 'panel', boolean>
  onFull: () => void
  // Change was pressed, which has gone on to changing what was picked.
  onChange: (button: Element) => void
}) {
  const { run } = props
  const isPlaying = usePlaying()
  const isRepeating = useEditor(({ passage }) => passage !== undefined)
  const instrument = useEditor(
    (editor) => partAt(editor.score, partAtSelection(editor)).instrument,
  )
  const isEditing = useEditor(({ mode }) => mode.name !== 'view')
  const isPicked = useEditor(
    ({ mode }) => mode.name === 'view' && mode.touched !== undefined,
  )
  const { id, icon } = windowFor(instrument)
  return (
    <FootBar label="Score">
      <PlayTool run={run} hasWord fromHere={isEditing || isPicked} />
      <Tool
        id="repeat"
        run={run}
        icon="repeat"
        text="Repeat"
        pressed={isPlaying && isRepeating}
      />
      <Tool
        id={id}
        run={run}
        icon={icon}
        text={INSTRUMENT_NAMES[instrument]}
        pressed={props.isShown[id]}
      />
      <FootButton icon="expand" word="Full screen" onPress={props.onFull} />
      {isEditing ? (
        <Tool id="view" run={run} icon="check" text="Done" isMain />
      ) : (
        <FootButton
          icon="pencil"
          word={isPicked ? 'Change' : 'Write'}
          isMain
          onPress={(button) => {
            run(commandById(isPicked ? 'edit' : 'notes'))
            if (isPicked) props.onChange(button)
          }}
        />
      )}
    </FootBar>
  )
}
