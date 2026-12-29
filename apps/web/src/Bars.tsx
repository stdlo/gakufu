import { eventAt, type DurationBase } from '@gakufu/core'
import { useRef, useState } from 'react'
import { Icon } from './icons.tsx'
import { setSpeed } from './playback.ts'
import { Opener, Popover } from './Popover.tsx'
import { commandById } from './lookup.ts'
import { DISTANCES } from './scoreCommands.ts'
import { useEditor } from './store.ts'
import { toCheck } from './toCheck.ts'
import { useWholeRow } from './wholeRow.ts'
import { closingFirst, MenuOpener } from './CommandMenu.tsx'
import { HelpOpener } from './Help.tsx'
import { ToCheckCount } from './ToCheck.tsx'
import { hint, keepFocus, Tool, type Run } from './Tool.tsx'

// Each length's note in the music font, shortest first as the number
// keys have them. The two shortest are apart, since Measures does not offer
// them and a phone puts what a mode does not offer last.
const SHORTEST: [DurationBase, string][] = [
  ['64th', '\uE1DD'],
  ['32nd', '\uE1DB'],
]
const LENGTHS: [DurationBase, string][] = [
  ['16th', '\uE1D9'],
  ['eighth', '\uE1D7'],
  ['quarter', '\uE1D5'],
  ['half', '\uE1D3'],
  ['whole', '\uE1D2'],
]

// More of the music font: a dot after a note, a triplet's number, the signs
// of an accidental, the hairpins, the pedal's mark, and the 8va an octave
// line starts with.
const DOT = '\uE1E7'
const TRIPLET = '\uE883'
const SHARP = '\uE262'
const FLAT = '\uE260'
const CRESCENDO = '\uE53E'
const DIMINUENDO = '\uE53F'
const PEDAL = '\uE650'
const OTTAVA = '\uE511'

// What the top bar has words on, the least needed first: the count is told by
// its number, the slider by its percentage, and Help and the command list by
// signs that every app has. What is done to the score keeps its words longest.
const WORDED = [
  '.to-check',
  '.speed',
  '.help-opener',
  '.commands',
  '.piano-opener',
  '.app-options',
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

// The bar every score has: where you are, viewing or editing, playing,
// and the way to everything else. A phone's has no room for Options and
// Help, which open from the foot of “This score” and from its status line.
export function TopBar(props: {
  run: Run
  // Where the way back goes for a score read in a list: to the list, by
  // its name.
  back: { to: string; name: string } | undefined
  playing: boolean
  sidePanel: boolean
  // Whether the piano keys are shown under the score.
  piano: boolean
  // Whether the list of what is left to check is shown.
  checks: boolean
  // Whether the command list is open.
  listing: boolean
}) {
  // The speed the slider shows. Each score opens at its own tempo.
  const [speed, setSpeedShown] = useState(1)
  const { run } = props
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const left = useEditor((editor) => toCheck(editor.score).length)
  const bar = useRef<HTMLElement>(null)
  useWholeRow(bar, leastNeededWords)
  const speedName = `Speed, ${percent(speed)}`
  const changeSpeed = (chosen: number) => {
    setSpeedShown(chosen)
    setSpeed(chosen)
  }
  return (
    <>
      <header className="bar top" ref={bar}>
        <a
          className="tool"
          href={props.back?.to ?? '#/'}
          aria-label={props.back ? 'Back to the list' : 'Back to the library'}
          title={props.back?.name ?? 'Library'}
        >
          <Icon name="back" />
        </a>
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
            <span>
              View<span className="now">, now editing</span>
            </span>
          </button>
          <button
            aria-pressed={!viewing}
            title={hint(commandById('edit'))}
            onPointerDown={keepFocus}
            onClick={() => viewing && run(commandById('edit'))}
          >
            <Icon name="pencil" />
            <span>
              Edit<span className="now">, now viewing</span>
            </span>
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
        <SpeedSlider
          speed={speed}
          onSpeed={changeSpeed}
          // The keyboard goes back to the score once a speed is picked.
          onPicked={(slider) => slider.blur()}
        />
        <Opener
          popover="speed"
          className="tool speed-opener"
          label={speedName}
          title="Speed"
          onPointerDown={keepFocus}
        >
          {percent(speed)}
        </Opener>
        <div className="fingering">
          <Tool
            id="panel"
            run={run}
            icon="panel"
            text="Fingering"
            pressed={props.sidePanel}
          />
        </div>
        <Opener
          popover="this-score"
          className="tool this-score"
          title="This score"
          onPointerDown={keepFocus}
        >
          <Icon name="sheet" />
          <span>This score</span>
        </Opener>
        <Opener
          popover="options"
          className="tool app-options"
          title={hint(commandById('options'))}
          onPointerDown={keepFocus}
        >
          <Icon name="sliders" />
          <span>Options</span>
        </Opener>
        <div className="commands">
          <Tool
            id="palette"
            run={run}
            icon="search"
            text="Commands"
            opened={props.listing}
          />
        </div>
        <div className="piano-opener">
          <Tool
            id="piano"
            run={run}
            icon="piano"
            text="Piano"
            label="Piano keys"
            pressed={props.piano}
          />
        </div>
        <HelpOpener />
        <ToCheckCount run={run} count={left} pressed={props.checks} />
      </header>
      <Popover id="speed" title={speedName}>
        <SpeedSlider speed={speed} onSpeed={changeSpeed} />
      </Popover>
    </>
  )
}

function percent(speed: number): string {
  return `${Math.round(speed * 100)}%`
}

// The playback's speed, which stands in the bar where that has room, and on
// a phone in what a button there opens.
function SpeedSlider(props: {
  speed: number
  onSpeed: (speed: number) => void
  onPicked?: (slider: HTMLInputElement) => void
}) {
  const { speed, onSpeed, onPicked } = props
  return (
    <label className="speed">
      <span>Speed</span>
      <input
        type="range"
        aria-label="Playback speed"
        min="0.4"
        max="1.5"
        step="0.05"
        value={speed}
        aria-valuetext={percent(speed)}
        onChange={(event) => onSpeed(Number(event.target.value))}
        onPointerUp={(event) => onPicked?.(event.currentTarget)}
      />
      <output aria-live="off">{percent(speed)}</output>
    </label>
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
// one place, whatever the mode: first those that work in every mode, then
// the length of the next note and the marks a note can carry, which some
// modes dim. What is wanted less often is in the menus its buttons open.
export function EditBar(props: {
  run: Run
  // Whether the typed line is open.
  lining: boolean
}) {
  const { run } = props
  // The length shown pressed: the selected note's own, or in Notes mode
  // the one the next note gets.
  const duration = useEditor((editor) => {
    const only =
      editor.mode.name === 'normal' &&
      editor.selection?.anchor === editor.selection?.head
        ? editor.selection?.head
        : undefined
    return only ? eventAt(editor.score, only).duration : editor.duration
  })
  const canUndo = useEditor((editor) => editor.past.length > 0)
  const canRedo = useEditor((editor) => editor.future.length > 0)
  const voice = useEditor((editor) =>
    editor.mode.name === 'notes'
      ? editor.cursor.voice
      : (editor.selection?.head.voice ?? 0),
  )
  return (
    <div className="bar edit" role="toolbar" aria-label="Editing">
      <div className="group undoing">
        <Tool id="undo" run={run} icon="undo" disabled={!canUndo} />
        <Tool id="redo" run={run} icon="redo" disabled={!canRedo} />
      </div>
      <div className="group modes" role="group" aria-label="Mode">
        <ModeTools run={run} />
      </div>
      <div className="group always">
        <Tool id="addMeasure" run={run} icon="plus" />
        <MenuOpener place="measure">Measure</MenuOpener>
        <Tool id="line" run={run} text="Line" opened={props.lining} />
        <TransposeOpener />
        <PlayInOpener />
      </div>
      <div className="group">
        {[SHORTEST, LENGTHS].map((lengths) => (
          <div
            key={lengths[0]?.[0]}
            className={lengths === SHORTEST ? 'lengths shortest' : 'lengths'}
          >
            {lengths.map(([base, glyph]) => (
              <Tool
                key={base}
                id={`length-${base}`}
                run={run}
                glyph={glyph}
                pressed={duration.base === base}
              />
            ))}
          </div>
        ))}
        <Tool
          id="dot"
          run={run}
          glyph={DOT}
          glyphKind="small"
          pressed={duration.dots > 0}
        />
        <Tool
          id="triplet"
          run={run}
          glyph={TRIPLET}
          glyphKind="small"
          pressed={duration.tuplet !== undefined}
        />
      </div>
      <div className="group">
        <Tool id="sharpen" run={run} glyph={SHARP} glyphKind="centred" />
        <Tool id="flatten" run={run} glyph={FLAT} glyphKind="centred" />
        <Tool id="tie" run={run} text="Tie" />
        <Tool id="slur" run={run} text="Slur" />
        <Tool id="crescendo" run={run} glyph={CRESCENDO} glyphKind="low" />
        <Tool id="diminuendo" run={run} glyph={DIMINUENDO} glyphKind="low" />
        <Tool id="pedal" run={run} glyph={PEDAL} glyphKind="low" />
        <MenuOpener place="octaves" glyph={OTTAVA}>
          Octave lines
        </MenuOpener>
        <MenuOpener place="marks">Marks</MenuOpener>
      </div>
      <div className="group segmented" role="group" aria-label="Voice">
        <Tool id="voice1" run={run} text="Voice 1" pressed={voice === 0} />
        <Tool id="voice2" run={run} symbol="2" pressed={voice === 1} />
      </div>
      <Opener
        popover="more"
        className="tool more-opener"
        title="More tools"
        onPointerDown={keepFocus}
      >
        More
      </Opener>
    </div>
  )
}

// What stands furthest along a phone's editing bar, as a list that its “More”
// button opens: what each button there opens, or does. On a short phone,
// whose score has no room to spare for the row of modes, they are first in
// the list.
export function MorePanel(props: { run: Run }) {
  const run = closingFirst('more', props.run)
  return (
    <Popover id="more" title="More">
      <div className="choices modes" role="group" aria-label="Mode">
        <ModeTools run={run} />
      </div>
      <div className="choices">
        <Tool id="addMeasure" run={run} text="Add a measure" />
        <MenuOpener place="measure">Measure</MenuOpener>
        <MenuOpener place="marks">Marks</MenuOpener>
        <MenuOpener place="octaves">Octave lines</MenuOpener>
        <Tool id="line" run={run} text="Line" />
        <TransposeOpener />
        <PlayInOpener />
        <Tool id="voice1" run={run} text="Voice 1" />
        <Tool id="voice2" run={run} text="Voice 2" />
      </div>
    </Popover>
  )
}

function TransposeOpener() {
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

function PlayInOpener() {
  return (
    <Opener
      popover="play-in"
      className="tool"
      title={hint(commandById('playIn'))}
      onPointerDown={keepFocus}
    >
      Play in
    </Opener>
  )
}

// Transposing by the usual distances, which stays open to go on from one to
// the next and to select something else to move.
export function TransposePanel(props: { run: Run }) {
  const { run } = props
  return (
    <Popover id="transpose" title="Transpose" staysOpen>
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
