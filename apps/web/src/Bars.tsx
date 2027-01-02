import type { Back } from './BackLink.tsx'
import { Icon } from './icons.tsx'
import { Opener } from './Popover.tsx'
import { buttonWord, commandById } from './lookup.ts'
import { keyName } from './keyNames.ts'
import { useEditor } from './store.ts'
import { isStacking } from './modes.ts'
import { DotTool, LengthTools } from './noteTools.tsx'
import { issuesOf } from './issues.ts'
import type { Command } from './command.ts'
import { IssueCount } from './Issues.tsx'
import { keepFocus } from './keepFocus.ts'
import { PieceBar, wordsOf } from './PieceBar.tsx'
import { FLAT, REST, SHARP } from './pictures.ts'
import { usePlaying, useWaiting } from './playback.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { ListBar, type ReadIn } from './ListBar.tsx'
import { PlayTool } from './PlayTool.tsx'
import { usePointer } from './pointer.ts'
import { StepTools } from './StepTools.tsx'
import { TABS, type Tab } from './tabs.ts'
import { CommandTool, hint, Tool, type Run } from './Tool.tsx'
import { step } from './useUndoTaps.ts'

// What the top bar has words on, the least needed first: the count is told by
// its number, and Edit is the last to lose its word. Help, the full screen,
// and Options are signs that every app has, and never have one.
const leastNeededWords = wordsOf([
  '.issue-count',
  '.piano',
  '.fingering',
  '.edit-score',
])

// What a finger has beside Options once there is something to undo or redo. While
// the score is viewed it asks first, since nothing pressed there changes it.
function TouchSteps({ run }: { run: Run }) {
  const isViewing = useEditor(({ mode }) => mode.name === 'view')
  const hasSteps = useEditor(
    ({ past, future }) => past.length + future.length > 0,
  )
  if (!hasSteps) return null
  return (
    <div className="steps" role="toolbar" aria-label="Undo and redo">
      <StepTools
        goesTo="normal"
        run={
          isViewing
            ? ({ id }) => step(run, id === 'redo' ? 'redo' : 'undo')
            : run
        }
      />
    </div>
  )
}

// The bar over every score. With a mouse it has Edit, which is on while the
// score is changed, what plays it, and the way to everything else, and a score
// that is read has the few tools that go with reading. A finger has those at the
// foot, and here a few round buttons over the page.
export function TopBar(props: {
  run: Run
  back: Back
  playing: boolean
  // Whether the pages are turned by a press, as in a list.
  reading: boolean
  isFull: boolean
  onFull: () => void
  sidePanel: boolean
  piano: boolean
  // Whether the list of issues is shown.
  issues: boolean
  // Whether Find is open.
  finding: boolean
  title: string
  // The list that a finger goes through from here, where there is one.
  list: ReadIn | undefined
}) {
  const { run, sidePanel, piano, title, list, isFull } = props
  const composer = useEditor((editor) => editor.score.composer)
  const left = useEditor((editor) => issuesOf(editor.score).length)
  const isByTouch = usePointer() === 'touch'
  if (isByTouch) {
    return (
      <PieceBar
        back={props.back}
        title={title}
        by={composer}
        isFull={isFull}
        onFull={props.onFull}
        leastNeeded={leastNeededWords}
        isBare
      >
        {list && <ListBar title={title} list={list} isAtTop />}
        {isFull && props.playing && (
          <div className="steps">
            <PlayTool run={run} />
          </div>
        )}
        {!isFull && <TouchSteps run={run} />}
      </PieceBar>
    )
  }
  return (
    <PieceBar
      back={props.back}
      title={title}
      by={composer}
      isFull={isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
      beforeEnd={<IssueCount run={run} count={left} pressed={props.issues} />}
    >
      {props.reading ? (
        <ReadingTools
          run={run}
          sidePanel={sidePanel}
          piano={piano}
          hasIssues={left > 0}
        />
      ) : (
        <WorkingTools
          run={run}
          playing={props.playing}
          sidePanel={sidePanel}
          piano={piano}
          finding={props.finding}
          hasIssues={left > 0}
        />
      )}
    </PieceBar>
  )
}

// Where the row is full the way to the issues stands in its place, for as
// long as there are any.
function FingeringTool(props: {
  run: Run
  sidePanel: boolean
  givesWay: boolean
}) {
  return (
    <div className="fingering" data-gives-way={props.givesWay || undefined}>
      <Tool
        id="panel"
        run={props.run}
        icon="panel"
        text="Fingering"
        pressed={props.sidePanel}
      />
    </div>
  )
}

function PianoTool(props: { run: Run; piano: boolean }) {
  return (
    <div className="piano">
      <Tool
        id="piano"
        run={props.run}
        icon="piano"
        text="Piano"
        pressed={props.piano}
      />
    </div>
  )
}

// What goes with reading a score.
function ReadingTools(props: {
  run: Run
  sidePanel: boolean
  piano: boolean
  hasIssues: boolean
}) {
  const { run } = props
  const playing = usePlaying()
  const waiting = useWaiting()
  return (
    <div className="pod reading-tools" role="toolbar" aria-label="Score">
      <div className="plays" data-going={playing || waiting || undefined}>
        <PlayTool run={run} />
      </div>
      <FingeringTool
        run={run}
        sidePanel={props.sidePanel}
        givesWay={props.hasIssues}
      />
      <PianoTool run={run} piano={props.piano} />
      <div className="edit-score">
        <Tool id="edit" run={run} icon="pencil" text="Edit" />
      </div>
    </div>
  )
}

// The one switch between viewing and editing: on while the score is changed,
// and a press then goes back to viewing, as Escape does from Normal.
function EditSwitch(props: { run: Run }) {
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const command = commandById(viewing ? 'edit' : 'view')
  return (
    <div className="edit-score">
      <button
        className="tool"
        aria-pressed={!viewing}
        aria-description={hint(command)}
        onPointerDown={keepFocus}
        onClick={() => props.run(command)}
      >
        <Icon name="pencil" />
        <span>Edit</span>
      </button>
    </div>
  )
}

// Find as a field that shows its key: a press opens the line it is typed on.
function FindField(props: { run: Run; finding: boolean }) {
  const command = commandById('find')
  return (
    <button
      className="tool find-field"
      aria-label="Find"
      aria-expanded={props.finding}
      aria-description={hint(command)}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      <Icon name="search" />
      <span>Find</span>
      {command.alsoKey && <kbd>{keyName(command.alsoKey)}</kbd>}
    </button>
  )
}

function WorkingTools(props: {
  run: Run
  playing: boolean
  sidePanel: boolean
  piano: boolean
  finding: boolean
  hasIssues: boolean
}) {
  const { run } = props
  const isRepeating = useEditor((editor) => editor.passage !== undefined)
  return (
    <>
      <div className="pod middle" role="group" aria-label="Edit and play">
        <EditSwitch run={run} />
        <PlayTool run={run} />
        <Tool
          id="repeat"
          run={run}
          icon="repeat"
          pressed={props.playing && isRepeating}
        />
      </div>
      <div className="pod instruments">
        <FingeringTool
          run={run}
          sidePanel={props.sidePanel}
          givesWay={props.hasIssues}
        />
        <PianoTool run={run} piano={props.piano} />
      </div>
      <FindField run={run} finding={props.finding} />
    </>
  )
}

// A button that goes to a mode, pressed while it is on. A press then leaves the
// mode, as Escape does.
function ModeTool(props: {
  run: Run
  mode: Exclude<Tab, 'marks'> | 'measures'
  word: string
}) {
  const { mode, word } = props
  const isOn = useEditor((editor) => editor.mode.name === mode)
  return (
    <Tool
      id={isOn ? 'normal' : mode}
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
      <ModeTool key={tab} run={run} mode={tab} word={word} />
    ),
  )
}

// The bar for changing the score. While the score is viewed its tools are not
// drawn, and its strip stays, as bare desk, so that nothing on the screen moves
// as editing starts and ends. Every tool has one place, whatever the mode, in
// groups that are joined where they are one choice: undo, the tabs of what is
// written, the length of the next note with the rest and Chord, and what most notes are
// given, which some modes dim. What is wanted less often is in the menus its
// last buttons open.
export function EditBar(props: { run: Run }) {
  const { run } = props
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const stacking = useEditor(isStacking)
  if (viewing) return <div className="bar edit" data-away />
  return (
    <div className="bar edit" role="toolbar" aria-label="Editing">
      <div className="pod group">
        <StepTools run={run} />
      </div>
      <div className="pod group">
        <div className="joined modes" role="group" aria-label="What to write">
          <TabTools run={run} />
        </div>
        <ModeTool run={run} mode="measures" word="Whole measure" />
      </div>
      <div className="pod group">
        <div className="joined" role="group" aria-label="Length">
          <LengthTools run={run} />
          <DotTool run={run} />
          <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
        </div>
        <Tool id="stacking" run={run} text="Chord" pressed={stacking} />
      </div>
      <div className="pod group">
        <Tool id="sharpen" run={run} glyph={SHARP} glyphKind="centred" />
        <Tool id="flatten" run={run} glyph={FLAT} glyphKind="centred" />
        <Tool id="tie" run={run} text="Tie" />
        <Tool id="slur" run={run} text="Slur" />
      </div>
      <div className="pod group">
        <PictureOpener menu="more" />
        <PictureOpener menu="measure" />
      </div>
    </div>
  )
}

// The button of a command that the table lists in “+”. Play in opens a panel,
// which stands where its opener does.
export function ListedTool(props: { command: Command; run: Run }) {
  const { command, run } = props
  if (command.id !== 'playIn') {
    return (
      <CommandTool command={command} run={run} text={buttonWord(command)} />
    )
  }
  return (
    <Opener
      popover="play-in"
      className="tool"
      says={hint(command)}
      onPointerDown={keepFocus}
    >
      {buttonWord(command)}
    </Opener>
  )
}
