import type { DurationBase } from '@gakufu/core'
import { useRef } from 'react'
import { Icon } from './icons.tsx'
import { Opener, Popover } from './Popover.tsx'
import { buttonWord, commandById } from './lookup.ts'
import { DISTANCES } from './scoreCommands.ts'
import { useEditor } from './store.ts'
import { DotTool, FLAT, LengthTools, SHARP } from './noteTools.tsx'
import { toCheck } from './toCheck.ts'
import { useWholeRow } from './wholeRow.ts'
import { closingFirst, commandsAt, MenuOpener } from './CommandMenu.tsx'
import type { Command } from './command.ts'
import { HelpOpener } from './Help.tsx'
import { ToCheckCount } from './ToCheck.tsx'
import { CommandTool, hint, keepFocus, Tool, type Run } from './Tool.tsx'

const LENGTHS: DurationBase[] = ['16th', 'eighth', 'quarter', 'half', 'whole']

// What the top bar has words on, the least needed first: the count is told by
// its number, and Help and the command list by signs that every app has. What is done to the score keeps its words longest.
const WORDED = [
  '.to-check',
  '.help-opener',
  '.commands',
  '.fingering',
  '.this-score',
  '.read',
  '.segmented',
]

function leastNeededWords(bar: HTMLElement): Element[] {
  return WORDED.map((selector) => bar.querySelector(selector)).filter(
    (element) => element !== null,
  )
}

// Where the way back goes for a score read in a list: to the list, by its
// name.
export type Back = { to: string; name: string } | undefined

// The way back from the score, to its list or else to the library.
export function BackLink({ back }: { back: Back }) {
  return (
    <a
      className="tool"
      href={back?.to ?? '#/'}
      aria-label={back ? 'Back to the list' : 'Back to the library'}
      title={back?.name ?? 'Library'}
    >
      <Icon name="back" />
    </a>
  )
}

// The way to the score's menu, with its name on it where there is room.
export function ThisScoreOpener(props: { isNamed: boolean }) {
  return (
    <Opener
      popover="this-score"
      className="tool this-score"
      label={props.isNamed ? undefined : 'This score'}
      title="This score"
      onPointerDown={keepFocus}
    >
      <Icon name="sheet" />
      {props.isNamed && <span>This score</span>}
    </Opener>
  )
}

// The bar over every score for a mouse: where you are, viewing or editing,
// playing, and the way to everything else.
export function TopBar(props: {
  run: Run
  back: Back
  playing: boolean
  sidePanel: boolean
  // Whether the list of what is left to check is shown.
  checks: boolean
  // Whether the command list is open.
  listing: boolean
}) {
  const { run } = props
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const left = useEditor((editor) => toCheck(editor.score).length)
  const isRepeating = useEditor((editor) => editor.passage !== undefined)
  const bar = useRef<HTMLElement>(null)
  useWholeRow(bar, leastNeededWords)
  return (
    <header className="bar top" ref={bar}>
      <BackLink back={props.back} />
      <div className="score-name">
        <h1 title={title}>{title}</h1>
        {composer && <span>{composer}</span>}
      </div>
      <div className="segmented" role="group" aria-label="Viewing or editing">
        <button
          aria-pressed={viewing}
          title={hint(commandById('view'))}
          onPointerDown={keepFocus}
          onClick={() => run(commandById('view'))}
        >
          <Icon name="eye" />
          <span>View</span>
        </button>
        <button
          aria-pressed={!viewing}
          title={hint(commandById('edit'))}
          onPointerDown={keepFocus}
          onClick={() => viewing && run(commandById('edit'))}
        >
          <Icon name="pencil" />
          <span>Edit</span>
        </button>
      </div>
      {viewing && (
        <div className="read">
          <Tool id="read" run={run} icon="stand" text="Read" />
        </div>
      )}
      <Tool
        id="play"
        run={run}
        icon={props.playing ? 'pause' : 'play'}
        label={props.playing ? 'Pause' : 'Play'}
      />
      <Tool
        id="repeat"
        run={run}
        icon="repeat"
        pressed={props.playing && isRepeating}
      />
      <div className="fingering">
        <Tool
          id="panel"
          run={run}
          icon="panel"
          text="Fingering"
          pressed={props.sidePanel}
        />
      </div>
      <ThisScoreOpener isNamed />
      <div className="commands">
        <Tool
          id="palette"
          run={run}
          icon="search"
          text="Commands"
          opened={props.listing}
        />
      </div>
      <HelpOpener />
      <ToCheckCount run={run} count={left} pressed={props.checks} />
    </header>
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
      <Tool id="lyrics" run={run} text="Lyrics" pressed={mode === 'lyrics'} />
      <Tool id="chords" run={run} text="Chords" pressed={mode === 'chords'} />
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

// The bar for changing the score, shown only while editing. Every tool has
// one place, whatever the mode: undo, the modes, the length of the next note,
// and what most notes are given, which some modes dim. What is wanted less
// often is in the menus its last buttons open.
export function EditBar(props: { run: Run }) {
  const { run } = props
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
        <MenuOpener place="marks">Marks</MenuOpener>
      </div>
      <div className="group">
        <MenuOpener place="measure">Measure</MenuOpener>
        <Opener popover="more" className="tool" onPointerDown={keepFocus}>
          More
        </Opener>
      </div>
    </div>
  )
}

// What the editing bar has no button for, in one press more, as the table of
// commands has it. A choice closes it, and the ways into other panels open
// them in its place.
export function MorePanel(props: { run: Run }) {
  const run = closingFirst('more', props.run)
  return (
    <Popover id="more" title="More">
      <div className="actions">
        {commandsAt('more').map((command) => (
          <ListedTool key={command.title} command={command} run={run} />
        ))}
        <MenuOpener place="octaves">Octave lines</MenuOpener>
        <TransposeOpener />
      </div>
    </Popover>
  )
}

export function TransposeOpener() {
  return (
    <Opener
      popover="transpose"
      className="tool"
      title="Transpose"
      onPointerDown={keepFocus}
    >
      Transpose
    </Opener>
  )
}

// The button of a command that the table lists in “More” or in “+”. Play in
// opens a panel, which stands where its opener does.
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
      title={hint(command)}
      onPointerDown={keepFocus}
    >
      {buttonWord(command)}
    </Opener>
  )
}

// Transposing by the usual distances, which stays open to go on from one to
// the next and to select something else to move.
export function TransposePanel(props: { run: Run }) {
  const { run } = props
  return (
    <Popover id="transpose" title="Transpose" staysOpen standsUnder="more">
      <p>What is selected, or the whole score.</p>
      {[...DISTANCES.keys()].map((semitones) => (
        <div key={semitones} className="segmented">
          <Tool
            id={`transpose-${semitones}`}
            run={run}
            text={`Down ${DISTANCES.get(semitones)}`}
          />
          <Tool
            id={`transpose+${semitones}`}
            run={run}
            text={`Up ${DISTANCES.get(semitones)}`}
          />
        </div>
      ))}
    </Popover>
  )
}
