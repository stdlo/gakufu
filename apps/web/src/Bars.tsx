import { eventAt, measureNumbers, STEPS, type DurationBase } from '@gakufu/core'
import { useState } from 'react'
import { commandById, keysText, type Command } from './commands.ts'
import { Icon, type IconName } from './icons.tsx'
import { setSpeed } from './playback.ts'
import { PopoverHeading } from './PopoverHeading.tsx'
import { MODE_WORD, selectedMeasures, type Editor } from './editor.ts'
import { hintsIn } from './keys.ts'
import { useEditor } from './store.ts'

// Each length's note in the music font, shortest first as the number
// keys have them.
const LENGTHS: [DurationBase, string][] = [
  ['64th', '\uE1DD'],
  ['32nd', '\uE1DB'],
  ['16th', '\uE1D9'],
  ['eighth', '\uE1D7'],
  ['quarter', '\uE1D5'],
  ['half', '\uE1D3'],
  ['whole', '\uE1D2'],
]

// A quarter rest in the music font.
const REST = '\uE4E5'

type Run = (command: Command) => void

function hint(command: Command): string {
  const keys = keysText(command)
  return keys ? `${command.title} (${keys})` : command.title
}

// Keeps a click from leaving the focus on a bar's button, where the next
// Space, meant to play, would press the button again. The button is
// still reached and pressed from the keyboard.
function keepFocus(event: React.PointerEvent): void {
  event.preventDefault()
}

// A button that runs one command. It takes its hint and its key from
// the command, so the bar and the command list never disagree.
function Tool(props: {
  id: string
  run: Run
  icon?: IconName
  // A character of the music font to show.
  glyph?: string
  // Words on the button, which are then its name.
  text?: string
  // A symbol on the button, which is named by its command or by `label`.
  symbol?: string
  label?: string
  pressed?: boolean
  disabled?: boolean
}) {
  const command = commandById(props.id)
  return (
    <button
      className={props.glyph ? 'tool glyph' : 'tool'}
      aria-label={props.text ? undefined : (props.label ?? command.title)}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      title={hint(command)}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.glyph}
      {props.symbol}
      {props.text && <span>{props.text}</span>}
    </button>
  )
}

// The bar every score has: where you are, viewing or editing, playing,
// and the way to everything else.
export function TopBar(props: {
  run: Run
  playing: boolean
  sidePanel: boolean
}) {
  // The speed the slider shows. Each score opens at its own tempo.
  const [speed, setSpeedShown] = useState(1)
  const { run } = props
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  return (
    <header className={viewing ? 'bar top viewing' : 'bar top'}>
      <a
        className="tool"
        href="#/"
        aria-label="Back to the library"
        title="Library"
      >
        <Icon name="back" />
      </a>
      <div className="score-name">
        <h1>{title}</h1>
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
      <span className="gap" />
      <Tool
        id="play"
        run={run}
        icon={props.playing ? 'pause' : 'play'}
        label={props.playing ? 'Pause' : 'Play'}
      />
      <label className="speed" title="How fast the score plays">
        <span>Speed</span>
        <input
          type="range"
          aria-label="Playback speed"
          min="0.4"
          max="1.5"
          step="0.05"
          value={speed}
          aria-valuetext={`${Math.round(speed * 100)}%`}
          onChange={(event) => {
            const chosen = Number(event.target.value)
            setSpeedShown(chosen)
            setSpeed(chosen)
          }}
          // The keyboard goes back to the score once a speed is picked.
          onPointerUp={(event) => event.currentTarget.blur()}
        />
        <output aria-live="off">{Math.round(speed * 100)}%</output>
      </label>
      <Tool
        id="panel"
        run={run}
        icon="panel"
        text="Fingering"
        pressed={props.sidePanel}
      />
      <button
        className="tool"
        popoverTarget="options"
        aria-label="Options"
        title={hint(commandById('options'))}
      >
        <Icon name="sliders" />
      </button>
      <Tool id="palette" run={run} icon="search" text="Commands" />
    </header>
  )
}

// The bar for changing the score, shown only while editing: undo, the
// length of the next note, and the marks a note can carry.
export function EditBar(props: { run: Run }) {
  const { run } = props
  const entering = useEditor((editor) => editor.mode.name === 'notes')
  const stacking = useEditor(
    ({ mode }) => mode.name === 'notes' && mode.stacking,
  )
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
      <div className="group">
        <Tool id="undo" run={run} icon="undo" disabled={!canUndo} />
        <Tool id="redo" run={run} icon="redo" disabled={!canRedo} />
      </div>
      <div className="group">
        <Tool
          id="notes"
          run={run}
          icon="note"
          text="Write notes"
          pressed={entering}
        />
      </div>
      <div className="group">
        <div className="lengths">
          {LENGTHS.map(([base, glyph]) => (
            <Tool
              key={base}
              id={`length-${base}`}
              run={run}
              glyph={glyph}
              pressed={duration.base === base}
            />
          ))}
        </div>
        <Tool id="dot" run={run} symbol="•" pressed={duration.dots > 0} />
        <Tool
          id="triplet"
          run={run}
          symbol="3"
          pressed={duration.tuplet !== undefined}
        />
        <div className="rest">
          <Tool id="rest" run={run} glyph={REST} disabled={!entering} />
        </div>
        <Tool
          id="stacking"
          run={run}
          text="Stack"
          pressed={stacking}
          disabled={!entering}
        />
      </div>
      <div className="group">
        <Tool id="sharpen" run={run} symbol="♯" />
        <Tool id="flatten" run={run} symbol="♭" />
        <Tool id="tie" run={run} text="Tie" />
        <Tool id="slur" run={run} text="Slur" />
      </div>
      <div className="group segmented" role="group" aria-label="Voice">
        <Tool id="voice1" run={run} text="Voice 1" pressed={voice === 0} />
        <Tool id="voice2" run={run} symbol="2" pressed={voice === 1} />
      </div>
      <div className="group">
        <Tool id="lyrics" run={run} text="Lyrics" />
        <Tool id="chords" run={run} text="Chord" />
        <Tool id="addMeasure" run={run} icon="plus" text="Measure" />
      </div>
      <div className="group">
        <button
          className="tool"
          popoverTarget="transpose"
          onPointerDown={keepFocus}
        >
          Transpose
        </button>
      </div>
      <div id="transpose" popover="auto" className="transpose-menu">
        <PopoverHeading title="Transpose" popover="transpose" />
        <p>
          The whole piece with its key signatures, or only the selected notes
          when more than one is selected.
        </p>
        {TRANSPOSITIONS.map(([semitones, name]) => (
          <div key={semitones} className="segmented">
            <Tool
              id={`transpose-${semitones}`}
              run={run}
              text={`Down ${name}`}
            />
            <Tool id={`transpose+${semitones}`} run={run} text={`Up ${name}`} />
          </div>
        ))}
        <p>Other distances are in the command list: type "transpose".</p>
      </div>
    </div>
  )
}

// The bar under the score that stands in for a keyboard while editing on
// a touch screen; the stylesheet shows it only there. It holds what a
// keyboard's arrows and Backspace do, and while writing, its letters.
export function TouchBar(props: { run: Run }) {
  const { run } = props
  const entering = useEditor((editor) => editor.mode.name === 'notes')
  return (
    <div className="bar touch" role="toolbar" aria-label="Notes">
      {entering && (
        <div className="keys">
          {STEPS.map((step) => (
            <Tool key={step} id={`note-${step}`} run={run} symbol={step} />
          ))}
          <Tool id="rest" run={run} glyph={REST} />
        </div>
      )}
      <div className="keys">
        <Tool id="previous" run={run} icon="left" />
        <Tool id="next" run={run} icon="right" />
        <Tool id="up" run={run} icon="up" />
        <Tool id="down" run={run} icon="down" />
        <Tool id="octaveUp" run={run} icon="up" symbol="8" />
        <Tool id="octaveDown" run={run} icon="down" symbol="8" />
        <Tool id="delete" run={run} icon="erase" />
      </div>
    </div>
  )
}

// The distances the Transpose button offers, in semitones.
const TRANSPOSITIONS: [number, string][] = [
  [1, 'a semitone'],
  [2, 'a tone'],
  [12, 'an octave'],
]

// The measures selected in Measures mode by their numbers, as '4 of 8'
// or '4 to 6 of 8', and whether on both staves.
function measuresDetail(editor: Editor): string {
  const numbers = measureNumbers(editor.score.measures)
  const selected = selectedMeasures(editor).map(({ measure }) => measure)
  const name = (measure: number) =>
    numbers[measure] === 0 ? 'the pickup' : String(numbers[measure])
  const first = name(Math.min(...selected))
  const last = name(Math.max(...selected))
  const span = first === last ? first : `${first} to ${last}`
  const staves = new Set(selectedMeasures(editor).map(({ staff }) => staff))
  return (
    `${span} of ${numbers.at(-1)}` + (staves.size > 1 ? ' · both staves' : '')
  )
}

// What a mode's word on the status line is followed by: what of the mode
// can differ while it is on.
function modeDetail(editor: Editor): string | undefined {
  const { mode } = editor
  if (mode.name === 'notes' && mode.stacking) return 'stack'
  if (mode.name === 'lyrics') return `verse ${mode.verse}`
  if (mode.name === 'measures') return measuresDetail(editor)
  return undefined
}

// The line at the bottom: the mode, what its keys do, where the selection
// is, and anything that needs saying. The mode's word stands in a block of
// the mode's colour and is no key hint, so hiding the hints leaves it.
export function StatusLine(props: { unsaved: boolean; hints: boolean }) {
  const mode = useEditor((editor) => editor.mode.name)
  const detail = useEditor(modeDetail)
  const notice = useEditor((editor) => editor.notice)
  const measure = useEditor((editor) =>
    editor.mode.name === 'notes'
      ? editor.cursor.measure
      : editor.selection?.head.measure,
  )
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  return (
    <footer className="status">
      <strong className="mode">{MODE_WORD[mode]}</strong>
      {detail && <span className="mode-detail">{detail}</span>}
      {props.hints && (
        <span className="hints">{hintsIn({ mode }).join(' · ')}</span>
      )}
      <span className="gap" />
      {notice && (
        <span className="notice" role="status">
          {notice}
        </span>
      )}
      {props.unsaved && (
        <span className="problem" role="alert">
          Not saved: the browser refused to store the score.
        </span>
      )}
      {measure !== undefined && (
        <span>
          {numbers[measure] === 0
            ? 'Pickup measure'
            : `Measure ${numbers[measure]} of ${numbers.at(-1)}`}
        </span>
      )}
    </footer>
  )
}
