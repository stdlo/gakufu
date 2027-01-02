import { partAt, type Instrument } from '@gakufu/core'
import { partAtSelection } from './editor.ts'
import { Icon, type IconName } from './icons.tsx'
import { INSTRUMENT_NAMES } from './instrument.ts'
import { keepFocus } from './keepFocus.ts'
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
    <div className="cells score-bar" role="toolbar" aria-label="Score">
      <PlayTool run={run} fromHere={isEditing || isPicked} />
      <Tool
        id="repeat"
        run={run}
        icon="repeat"
        pressed={isPlaying && isRepeating}
      />
      <Tool
        id={id}
        run={run}
        icon={icon}
        label={INSTRUMENT_NAMES[instrument]}
        pressed={props.isShown[id]}
      />
      <button
        className="tool"
        aria-label="Full screen"
        onPointerDown={keepFocus}
        onClick={props.onFull}
      >
        <Icon name="expand" />
      </button>
      {isEditing ? (
        <Tool id="view" run={run} icon="check" text="Done" isMain />
      ) : (
        <button
          className="tool primary"
          onPointerDown={keepFocus}
          onClick={({ currentTarget }) => {
            run(commandById(isPicked ? 'edit' : 'notes'))
            if (isPicked) props.onChange(currentTarget)
          }}
        >
          <Icon name="pencil" />
          <span>{isPicked ? 'Change' : 'Write'}</span>
        </button>
      )}
    </div>
  )
}
