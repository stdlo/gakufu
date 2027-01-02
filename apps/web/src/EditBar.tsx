import {
  choicesFor,
  FLATTER,
  inARow,
  kindSelected,
  SHARPER,
  type Choice,
  type Chosen,
} from './circle/circles.ts'
import type { Command } from './command.ts'
import { commandById } from './lookup.ts'
import { take, takingsOf } from './circle/middle.ts'
import { SignOf } from './circle/SignOf.tsx'
import { keepFocus } from './keepFocus.ts'
import { PictureOfItem } from './Menu.tsx'
import { isStacking } from './modes.ts'
import { MoreSelectedOpener } from './more/SelectedSheet.tsx'
import { PictureOpener } from './PictureMenu.tsx'
import { StepTools } from './StepTools.tsx'
import { update, useEditor } from './store.ts'
import { FingerKeys, LengthKeys } from './tabKeys.tsx'
import { TABS, tabOf, type Tab } from './tabs.ts'
import { CommandTool, hint, Tool, type Run } from './Tool.tsx'
import { WordTools } from './WordTools.tsx'

// A tab, pressed while it is on. A press then leaves it, as Escape does.
function TabTool(props: {
  run: Run
  tab: Exclude<Tab, 'marks'>
  word: string
}) {
  const { tab, word } = props
  const isOn = useEditor(({ mode }) => mode.name === tab)
  return (
    <Tool
      id={isOn ? 'normal' : tab}
      run={props.run}
      text={word}
      pressed={isOn}
    />
  )
}

// The five tabs of the keyboard. The marks are pictures, which open under
// theirs.
function TabTools({ run }: { run: Run }) {
  return TABS.map(({ tab, word }) =>
    tab === 'marks' ? (
      <PictureOpener key={tab} menu="marks" />
    ) : (
      <TabTool key={tab} run={run} tab={tab} word={word} />
    ),
  )
}

// The command whose key takes the same.
function commandTaking({ kind, isOnEveryStaff }: Chosen): Command {
  if (kind !== 'measure') return commandById('normal')
  return commandById(isOnEveryStaff ? 'staves' : 'measures')
}

// How much is taken, as in the middle of the circle: the note, its measure, or
// that for both hands.
function Takings() {
  const editor = useEditor((editor) => editor)
  return (
    <div className="joined takings" role="group" aria-label="What is changed">
      {takingsOf(editor).map(({ name, takes, isTaken }) => (
        <button
          key={`${takes.kind} ${takes.isOnEveryStaff}`}
          type="button"
          className="tool"
          aria-pressed={isTaken}
          aria-description={hint(commandTaking(takes))}
          onPointerDown={keepFocus}
          onClick={() => update((editor) => take(editor, takes))}
        >
          <span>{name}</span>
        </button>
      ))}
    </div>
  )
}

// A choice of the circle's as a tool: its sign and its name.
function ChoiceTool({ choice, run }: { choice: Choice; run: Run }) {
  const { command, sign, word } = choice
  return (
    command && (
      <CommandTool
        command={command}
        run={run}
        sign={<PictureOfItem picture={<SignOf sign={sign} />} />}
        text={word}
      />
    )
  )
}

// What can be done with what is selected: the circle's own choices.
function Choices({ run }: { run: Run }) {
  const editor = useEditor((editor) => editor)
  const chosen = kindSelected(editor)
  if (!chosen) return null
  return inARow(choicesFor(editor, chosen)).map((choice) => (
    <ChoiceTool key={choice.word} choice={choice} run={run} />
  ))
}

// What a tab writes with besides the letters that are typed, or while none is on,
// what can be done with what is selected.
function Keys({ run }: { run: Run }) {
  const tab = useEditor(({ mode }) => tabOf(mode))
  const isStacked = useEditor(isStacking)
  switch (tab) {
    case 'notes':
      return (
        <>
          <LengthKeys run={run} />
          <ChoiceTool choice={FLATTER} run={run} />
          <ChoiceTool choice={SHARPER} run={run} />
          <Tool id="stacking" run={run} text="Chord" pressed={isStacked} />
        </>
      )
    case 'lyrics':
      return <WordTools run={run} />
    case 'fingers':
      return <FingerKeys run={run} />
    case 'chords':
      return null
    default:
      return (
        <>
          <Takings />
          <Choices run={run} />
        </>
      )
  }
}

// The bar for changing the score with a mouse: undo, the five tabs, and then what
// the tab that is on writes with, or what can be done with what is selected. What
// is wanted less often is in •••. While the score is viewed its tools are not
// drawn, and its strip stays, as bare desk, so that nothing on the screen moves as
// editing starts and ends.
export function EditBar({ run }: { run: Run }) {
  const isViewing = useEditor(({ mode }) => mode.name === 'view')
  if (isViewing) return <div className="bar edit" data-away />
  return (
    <div className="bar edit" role="toolbar" aria-label="Editing">
      <div className="pod group">
        <StepTools run={run} />
      </div>
      <div className="pod group">
        <div className="joined modes" role="group" aria-label="What to write">
          <TabTools run={run} />
        </div>
      </div>
      <div className="pod group keys">
        <Keys run={run} />
        <MoreSelectedOpener />
      </div>
    </div>
  )
}
