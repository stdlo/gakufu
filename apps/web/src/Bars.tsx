import type { DurationBase } from '@gakufu/core'
import type { Back } from './BackLink.tsx'
import { Icon } from './icons.tsx'
import { Opener } from './Popover.tsx'
import { buttonWord, commandById } from './lookup.ts'
import { refuseWhileViewing } from './editor.ts'
import { update, useEditor } from './store.ts'
import { DotTool, FLAT, LengthTools, SHARP } from './noteTools.tsx'
import { issuesOf } from './issues.ts'
import type { Command } from './command.ts'
import { IssueCount } from './Issues.tsx'
import { keepFocus } from './keepFocus.ts'
import { PieceBar, wordsOf } from './PieceBar.tsx'
import { usePlaying, useWaiting } from './playback.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { PlayTool } from './PlayTool.tsx'
import { usePointer } from './pointer.ts'
import { CommandTool, hint, Tool, type Run } from './Tool.tsx'

const LENGTHS: DurationBase[] = ['16th', 'eighth', 'quarter', 'half', 'whole']

// What the top bar has words on, the least needed first: the count is told by
// its number, and Help, Find, and the full screen by signs that
// every app has. Options, which has what is done to the score, keeps its word
// longer.
const leastNeededWords = wordsOf([
  '.issue-count',
  '.help-opener',
  '.find-opener',
  '.full-screen',
  '.piano',
  '.fingering',
  '.options-opener',
  '.edit-score',
  '.segmented',
])

// The bar over every score. While it is worked on with a mouse it says whether
// the score is viewed or edited and has the way to everything else. A finger,
// and a score that is read, have the few tools that go with reading, and those
// that change it are a press on “Edit” away.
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
      {bare ? null : isByTouch || props.reading ? (
        <ReadingTools run={run} sidePanel={sidePanel} piano={piano} />
      ) : (
        <WorkingTools
          run={run}
          playing={props.playing}
          sidePanel={sidePanel}
          piano={piano}
          finding={props.finding}
        />
      )}
    </PieceBar>
  )
}

function FingeringTool(props: { run: Run; sidePanel: boolean }) {
  return (
    <div className="fingering">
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

// What goes with reading a score. While a finger changes it, the kit at the
// foot has what is needed, and these keep their places.
function ReadingTools(props: { run: Run; sidePanel: boolean; piano: boolean }) {
  const { run } = props
  const playing = usePlaying()
  const waiting = useWaiting()
  return (
    <div className="reading-tools" role="toolbar" aria-label="Score">
      <div className="plays" data-going={playing || waiting || undefined}>
        <PlayTool run={run} />
      </div>
      <FingeringTool run={run} sidePanel={props.sidePanel} />
      <PianoTool run={run} piano={props.piano} />
      <div className="edit-score">
        <Tool id="edit" run={run} icon="pencil" text="Edit" />
      </div>
    </div>
  )
}

function WorkingTools(props: {
  run: Run
  playing: boolean
  sidePanel: boolean
  piano: boolean
  finding: boolean
}) {
  const { run } = props
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const isRepeating = useEditor((editor) => editor.passage !== undefined)
  return (
    <>
      <div className="segmented" role="group" aria-label="Viewing or editing">
        <button
          aria-pressed={viewing}
          aria-description={hint(commandById('view'))}
          onPointerDown={keepFocus}
          onClick={() => run(commandById('view'))}
        >
          <Icon name="eye" />
          <span>View</span>
        </button>
        <button
          aria-pressed={!viewing}
          aria-description={hint(commandById('edit'))}
          onPointerDown={keepFocus}
          onClick={() => viewing && run(commandById('edit'))}
        >
          <Icon name="pencil" />
          <span>Edit</span>
        </button>
      </div>
      <PlayTool run={run} />
      <Tool
        id="repeat"
        run={run}
        icon="repeat"
        pressed={props.playing && isRepeating}
      />
      <FingeringTool run={run} sidePanel={props.sidePanel} />
      <PianoTool run={run} piano={props.piano} />
      <div className="find-opener">
        <Tool
          id="find"
          run={run}
          icon="search"
          text="Find"
          opened={props.finding}
        />
      </div>
    </>
  )
}

// A button for each mode of editing, the one that is on pressed.
function ModeTools(props: { run: Run }) {
  const { run } = props
  const mode = useEditor((editor) => editor.mode.name)
  return (
    <>
      <Tool id="normal" run={run} text="Normal" pressed={mode === 'normal'} />
      <Tool id="notes" run={run} text="Notes" pressed={mode === 'notes'} />
      <Tool
        id="fingers"
        run={run}
        text="Fingers"
        pressed={mode === 'fingers'}
      />
      <Tool id="lyrics" run={run} text="Words" pressed={mode === 'lyrics'} />
      <Tool
        id="chords"
        run={run}
        text="Chord names"
        pressed={mode === 'chords'}
      />
      {/* In Measures the button is the M key: both staves, or one. */}
      <Tool
        id={mode === 'measures' ? 'staves' : 'measures'}
        run={run}
        text="Measures"
        pressed={mode === 'measures'}
      />
    </>
  )
}

// The bar for changing the score. It is there while viewing too, with every
// tool dimmed, so that nothing on the screen moves as editing starts and ends.
// Every tool has one place, whatever the mode: undo, the modes, the length of
// the next note, and what most notes are given, which some modes dim. What is
// wanted less often is in the menus its last buttons open.
export function EditBar(props: { run: Run }) {
  const { run } = props
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const canUndo = useEditor((editor) => editor.past.length > 0)
  const canRedo = useEditor((editor) => editor.future.length > 0)
  return (
    <div className="bar edit" role="toolbar" aria-label="Editing">
      <div className="group">
        <Tool id="undo" run={run} icon="undo" disabled={!canUndo} />
        <Tool id="redo" run={run} icon="redo" disabled={!canRedo} />
      </div>
      <div className="group modes" role="group" aria-label="Mode">
        <ModeTools run={run} />
      </div>
      <div className="group">
        <LengthTools run={run} bases={LENGTHS} />
        <DotTool run={run} />
      </div>
      <div className="group">
        <Tool id="sharpen" run={run} glyph={SHARP} glyphKind="centred" />
        <Tool id="flatten" run={run} glyph={FLAT} glyphKind="centred" />
        <Tool id="tie" run={run} text="Tie" />
        <Tool id="slur" run={run} text="Slur" />
        {viewing ? <ShutMenu>Marks</ShutMenu> : <PictureOpener menu="marks" />}
      </div>
      <div className="group">
        {viewing ? (
          <>
            <ShutMenu>Measure</ShutMenu>
            <ShutMenu>Note</ShutMenu>
          </>
        ) : (
          <>
            <PictureOpener menu="measure" />
            <PictureOpener menu="more" />
          </>
        )}
      </div>
    </div>
  )
}

// What stands for the button of a menu while viewing, when nothing in the menu
// can be done: a press says so, as one on any tool there does.
function ShutMenu({ children: name }: { children: string }) {
  return (
    <button
      type="button"
      className="tool"
      aria-disabled
      aria-description={`${name}, while editing`}
      onPointerDown={keepFocus}
      onClick={() => update(refuseWhileViewing)}
    >
      <span>{name}</span>
    </button>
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
