import type { Back } from './BackLink.tsx'
import { Icon } from './icons.tsx'
import { commandById } from './lookup.ts'
import { keyName } from './keyNames.ts'
import { useEditor } from './store.ts'
import { issuesOf } from './issues.ts'
import { IssueCount } from './Issues.tsx'
import { keepFocus } from './keepFocus.ts'
import { PieceBar, wordsOf } from './PieceBar.tsx'
import { usePlaying, useWaiting } from './playback.ts'
import type { ReadIn } from './ListSteps.tsx'
import { PlayTool } from './PlayTool.tsx'
import { usePointer } from './pointer.ts'
import { StepTools } from './StepTools.tsx'
import { hint, Tool, type Run } from './Tool.tsx'
import { step } from './useUndoTaps.ts'

// What the top bar has words on, the least needed first: the count is told by
// its number, and Edit is the last to lose its word. Help, the full screen,
// and ••• are signs that every app has, and never have one.
const leastNeededWords = wordsOf([
  '.issue-count',
  '.piano',
  '.fingering',
  '.edit-score',
])

// What a finger has beside ••• once there is something to undo or redo. While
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
  // The list whose steps stand on the bar, where there is one.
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
        list={list}
        isFull={isFull}
        onFull={props.onFull}
        leastNeeded={leastNeededWords}
        isBare
      >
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
      list={list}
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
