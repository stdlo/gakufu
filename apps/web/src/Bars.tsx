import type { DurationBase } from '@gakufu/core'
import type { Back } from './BackLink.tsx'
import { Icon } from './icons.tsx'
import { Opener } from './Popover.tsx'
import { buttonWord, commandById } from './lookup.ts'
import { keyName } from './keyNames.ts'
import { useEditor } from './store.ts'
import { isStacking } from './modes.ts'
import { DotTool, FLAT, LengthTools, REST, SHARP } from './noteTools.tsx'
import { issuesOf } from './issues.ts'
import type { Command } from './command.ts'
import { IssueCount } from './Issues.tsx'
import { keepFocus } from './keepFocus.ts'
import { PieceBar, wordsOf } from './PieceBar.tsx'
import { usePlaying, useWaiting } from './playback.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { PlayTool } from './PlayTool.tsx'
import { usePointer } from './pointer.ts'
import { StepTools } from './StepTools.tsx'
import { CommandTool, hint, Tool, type Run } from './Tool.tsx'

const LENGTHS: DurationBase[] = ['16th', 'eighth', 'quarter', 'half', 'whole']

// What the top bar has words on, the least needed first: the count is told by
// its number, and Edit is the last to lose its word. Help, the full screen,
// and Options are signs that every app has, and never have one.
const leastNeededWords = wordsOf([
  '.issue-count',
  '.piano',
  '.fingering',
  '.edit-score',
])

// The bar over every score. With a mouse it has Edit, which is on while the
// score is changed, what plays it, and the way to everything else. A finger,
// and a score that is read, have the few tools that go with reading, and those
// that change it are a press on “Edit” away. While a finger changes the score,
// Undo and Redo stand in their place, beside Options, whatever is changed.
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
  // Whether the round button's circle has the tools, so that the bar is only
  // the way back and Options, each a round button over the page.
  bare: boolean
}) {
  const { run, sidePanel, piano, bare } = props
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const left = useEditor((editor) => issuesOf(editor.score).length)
  const isByTouch = usePointer() === 'touch'
  const isChanging = useEditor(({ mode }) => mode.name !== 'view')
  return (
    <PieceBar
      back={props.back}
      title={title}
      by={composer}
      isFull={props.isFull}
      onFull={props.onFull}
      leastNeeded={leastNeededWords}
      optionsHint={hint(commandById('options'))}
      bare={bare}
      beforeEnd={
        !bare && <IssueCount run={run} count={left} pressed={props.issues} />
      }
    >
      {isByTouch && isChanging ? (
        <div className="steps" role="toolbar" aria-label="Undo and redo">
          <StepTools run={run} />
        </div>
      ) : bare ? null : isByTouch || props.reading ? (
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

// The modes that have a button, each by its command and the word on it.
const MODES = [
  ['notes', 'Notes'],
  ['fingers', 'Fingers'],
  ['lyrics', 'Words'],
  ['chords', 'Chord names'],
  ['measures', 'Measures'],
] as const

// A button for each mode of editing, the one that is on pressed. A press on
// that one leaves the mode, as Escape does.
function ModeTools(props: { run: Run }) {
  const mode = useEditor((editor) => editor.mode.name)
  return MODES.map(([name, word]) => (
    <Tool
      key={name}
      id={mode === name ? 'normal' : name}
      run={props.run}
      text={word}
      pressed={mode === name}
    />
  ))
}

// The bar for changing the score. While the score is viewed its tools are not
// drawn, and its strip stays, as bare desk, so that nothing on the screen moves
// as editing starts and ends. Every tool has one place, whatever the mode, in
// groups that are joined where they are one choice: undo, the modes, the
// length of the next note with the rest and Chord, and what most notes are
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
        <div className="joined modes" role="group" aria-label="Mode">
          <ModeTools run={run} />
        </div>
      </div>
      <div className="pod group">
        <div className="joined" role="group" aria-label="Length">
          <LengthTools run={run} bases={LENGTHS} />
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
        <PictureOpener menu="marks" />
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
