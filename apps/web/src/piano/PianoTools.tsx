import { handOf, partAt, type DurationBase } from '@gakufu/core'
import { partAtSelection } from '../editor.ts'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import { keepingTyped } from '../keepingTyped.ts'
import { isTyping, toggleNotes } from '../modes.ts'
import { DotTool, LengthTools, REST } from '../noteTools.tsx'
import { useHasKeyboard } from '../pointer.ts'
import { goToStaff } from '../selection.ts'
import { useEditor } from '../store.ts'
import { Tool, type Run } from '../Tool.tsx'

// In the order of the bar over the score. A finger's kits have the longest first.
const LENGTHS: DurationBase[] = ['16th', 'eighth', 'quarter', 'half', 'whole']

const HAND_WORD = { left: 'Left', right: 'Right' }

// What the next key writes: the length, the dot, a rest, a tie, and the way back
// a step. They are of Notes, which a press on one goes to first.
function WritingTools(props: { run: Run; hasKit: boolean }) {
  const isWriting = useEditor(({ mode }) => mode.name === 'notes')
  const run: Run = (command) => {
    if (!isWriting) keepingTyped(toggleNotes)
    props.run(command)
  }
  const its = { run, goesTo: 'notes' } as const
  return (
    <div className="lengths" role="toolbar" aria-label="What a key writes">
      <LengthTools
        {...its}
        bases={props.hasKit ? LENGTHS.toReversed() : LENGTHS}
      />
      <DotTool {...its} />
      <Tool {...its} id="rest" glyph={REST} glyphKind="centred" />
      {!props.hasKit && (
        <>
          <Tool {...its} id="tie" text="Tie" />
          <Tool {...its} id="delete" icon="erase" label="Back one step" />
        </>
      )}
    </div>
  )
}

// The staff that the keys write on, by the hand it is for, where the part has
// two.
function Hands() {
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  const staff = useEditor(
    ({ selection, cursor }) => selection?.head.staff ?? cursor.staff,
  )
  if (part.staves.length < 2) return null
  // As the hands lie on the keys.
  const staves = part.staves.map((_, index) => index).toReversed()
  return (
    <div className="segmented" role="group" aria-label="Hand">
      {staves.map((index) => (
        <button
          key={index}
          aria-pressed={index === staff}
          title={`Staff of the ${handOf(part, index)} hand`}
          onPointerDown={keepFocus}
          onClick={() => keepingTyped((editor) => goToStaff(editor, index))}
        >
          {HAND_WORD[handOf(part, index)]}
        </button>
      ))}
    </div>
  )
}

// What the piano is worked with, on its title: what a key writes, the hand it
// writes for, an octave down or up, and the computer's keys as a piano's.
export function PianoTools(props: {
  run: Run
  // Whether a finger has a kit under the piano, which has Tie and Delete.
  hasKit: boolean
  onOctave: (by: 1 | -1) => void
}) {
  const { run, hasKit, onOctave } = props
  const isEditing = useEditor(({ mode }) => mode.name !== 'view')
  const typing = useEditor(isTyping)
  const hasKeyboard = useHasKeyboard()
  return (
    <>
      {isEditing && <WritingTools run={run} hasKit={hasKit} />}
      <div className="keyboard">
        <Hands />
        {([-1, 1] as const).map((by) => (
          <button
            key={by}
            className="tool octave"
            aria-label={by === 1 ? 'An octave higher' : 'An octave lower'}
            title={by === 1 ? 'An octave higher' : 'An octave lower'}
            onPointerDown={keepFocus}
            onClick={() => onOctave(by)}
          >
            <Icon name={by === 1 ? 'right' : 'left'} />
          </button>
        ))}
        {isEditing && hasKeyboard && (
          <Tool
            id="typing"
            run={run}
            icon="keyboard"
            label="Musical typing"
            pressed={typing}
          />
        )}
      </div>
    </>
  )
}
