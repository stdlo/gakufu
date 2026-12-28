import {
  eventAt,
  fingersOf,
  measureNumbers,
  PLUCKING_FINGERS,
  STEPS,
  type DurationBase,
} from '@gakufu/core'
import { Fragment, useState } from 'react'
import { NOTE_CHANGING, type Command } from './command.ts'
import { Icon, type IconName } from './icons.tsx'
import { setSpeed } from './playback.ts'
import { Opener, Popover } from './Popover.tsx'
import { MODE_WORD, type Editor } from './editor.ts'
import { fingersDetail } from './fingers.ts'
import { hintsIn } from './keys.ts'
import {
  commandById,
  isOffered,
  keysText,
  offeredWhen,
  whereOf,
} from './lookup.ts'
import { lengthNotice, measuresDetail } from './measures.ts'
import { DISTANCES } from './scoreCommands.ts'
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

// More of the music font: the repeat signs at the start and the end, a
// quarter rest, a dot after a note, a triplet's number, and the signs of an
// accidental.
const REPEAT_SIGNS = '\uE040 \uE041'
const REST = '\uE4E5'
const DOT = '\uE1E7'
const TRIPLET = '\uE883'
const SHARP = '\uE262'
const FLAT = '\uE260'

type Run = (command: Command) => void

// A tool's tooltip: what it does, its key, and where it works when that is
// not here.
function hint(command: Command, isHere = true): string {
  const keys = keysText(command)
  const named = keys ? `${command.title} (${keys})` : command.title
  return isHere ? named : `${named}, ${offeredWhen(command)}`
}

// Keeps a click from leaving the focus on a bar's button, where the next
// Space, meant to play, would press the button again. The button is
// still reached and pressed from the keyboard.
function keepFocus(event: React.PointerEvent): void {
  event.preventDefault()
}

// A button that runs one command. It takes its hint and its key from the
// command, so the bar and the command list never disagree. Where the mode
// does not offer the command the button keeps its place and is dimmed, and
// a press says where it works.
function Tool(props: {
  id: string
  run: Run
  icon?: IconName
  // A character of the music font to show. A note stands on its line of
  // text; an accidental or a rest is centred on it, and a dot or a tuplet's
  // number is small beside a note, so it is drawn larger.
  glyph?: string
  glyphKind?: 'centred' | 'small'
  // Words on the button, which are then its name.
  text?: string
  // A symbol on the button, which is named by its command or by `label`.
  symbol?: string
  label?: string
  pressed?: boolean
  disabled?: boolean
}) {
  const command = commandById(props.id)
  const offered = useEditor((editor) => isOffered(command, whereOf(editor)))
  return (
    <button
      className={['tool', props.glyph && 'glyph', props.glyphKind]
        .filter(Boolean)
        .join(' ')}
      aria-label={props.text ? undefined : (props.label ?? command.title)}
      aria-pressed={props.pressed && offered}
      aria-disabled={offered ? undefined : true}
      disabled={props.disabled}
      title={hint(command, offered)}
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
      <Opener
        popover="options"
        className="tool"
        label="Options"
        title={hint(commandById('options'))}
        onPointerDown={keepFocus}
      >
        <Icon name="sliders" />
      </Opener>
      <Tool id="palette" run={run} icon="search" text="Commands" />
    </header>
  )
}

// The bar for changing the score, shown only while editing. Every tool has
// one place, whatever the mode: first those that work in every mode, then
// the length of the next note and the marks a note can carry, which some
// modes dim.
export function EditBar(props: { run: Run }) {
  const { run } = props
  const mode = useEditor((editor) => editor.mode.name)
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
      <div className="group modes" role="group" aria-label="Mode">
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
      </div>
      <div className="group always">
        <Tool id="addMeasure" run={run} icon="plus" text="Measure" />
        <Tool id="line" run={run} text="Line" />
        <Opener
          popover="transpose"
          className="tool"
          title="Transpose the score, or what is selected"
          onPointerDown={keepFocus}
        >
          Transpose
        </Opener>
        <Opener
          popover="play-in"
          className="tool"
          title={hint(commandById('playIn'))}
          onPointerDown={keepFocus}
        >
          Play in
        </Opener>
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
        <div className="rest">
          <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
        </div>
        <Tool id="stacking" run={run} text="Stack" pressed={stacking} />
      </div>
      <div className="group">
        <Tool id="sharpen" run={run} glyph={SHARP} glyphKind="centred" />
        <Tool id="flatten" run={run} glyph={FLAT} glyphKind="centred" />
        <Tool id="tie" run={run} text="Tie" />
        <Tool id="slur" run={run} text="Slur" />
      </div>
      <div className="group segmented" role="group" aria-label="Voice">
        <Tool id="voice1" run={run} text="Voice 1" pressed={voice === 0} />
        <Tool id="voice2" run={run} symbol="2" pressed={voice === 1} />
      </div>
    </div>
  )
}

// The distances the Transpose button offers, in semitones.
const TRANSPOSITIONS = [1, 2, 12]

// Transposing by the usual distances, which stays open to go on from one to
// the next and to select something else to move.
export function TransposePanel(props: { run: Run }) {
  const { run } = props
  return (
    <Popover id="transpose" title="Transpose" staysOpen>
      <p>
        The whole score with its key signatures, or only what is selected:
        several notes, or whole measures in Measures mode.
      </p>
      {TRANSPOSITIONS.map((semitones) => (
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
      <p>Other distances are in the command list: type “transpose”.</p>
    </Popover>
  )
}

// The bar under the score that stands in for a keyboard while editing on
// a touch screen; the stylesheet shows it only there. It holds what a
// keyboard's arrows and Backspace do, where they do it, and a mode's own
// keys: the letters in Notes, the fingers in Fingers, and the repeat signs
// and endings in Measures.
export function TouchBar(props: { run: Run }) {
  const { run } = props
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const otherSide = useEditor(
    (editor) => editor.mode.name === 'fingers' && editor.mode.otherSide,
  )
  const fingering = mode === 'fingers' && instrument !== 'recorder'
  // In Measures the arrows go from measure to measure, as its keys do.
  const [back, on] =
    mode === 'measures'
      ? ['previousMeasure', 'nextMeasure']
      : ['previous', 'next']
  return (
    <div className="bar touch" role="toolbar" aria-label="Notes">
      {mode === 'notes' && (
        <div className="keys">
          {STEPS.map((step) => (
            <Tool key={step} id={`note-${step}`} run={run} symbol={step} />
          ))}
          <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
        </div>
      )}
      {fingering && (
        <div className="keys">
          {fingersOf(instrument).map((finger) => (
            <Tool
              key={finger}
              id={`${instrument === 'piano' ? 'finger' : 'fret'}-${finger}`}
              run={run}
              symbol={String(finger)}
            />
          ))}
          <Tool id="noFinger" run={run} symbol="–" />
          {instrument === 'piano' && (
            <Tool id="otherSide" run={run} symbol="~" pressed={otherSide} />
          )}
        </div>
      )}
      {mode === 'measures' && (
        <div className="keys">
          <Tool id="repeats" run={run} glyph={REPEAT_SIGNS} />
          <Tool id="firstEnding" run={run} symbol="1." />
          <Tool id="secondEnding" run={run} symbol="2." />
        </div>
      )}
      <div className="keys">
        {fingering &&
          instrument === 'guitar' &&
          PLUCKING_FINGERS.map((pluck) => (
            <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
          ))}
        <Tool id={back} run={run} icon="left" />
        <Tool id={on} run={run} icon="right" />
        {fingering && <Tool id="removeFingers" run={run} icon="erase" />}
        {NOTE_CHANGING.includes(mode) && (
          <>
            <Tool id="up" run={run} icon="up" />
            <Tool id="down" run={run} icon="down" />
            <Tool id="octaveUp" run={run} icon="up" symbol="8" />
            <Tool id="octaveDown" run={run} icon="down" symbol="8" />
            <Tool id="delete" run={run} icon="erase" />
          </>
        )}
      </div>
    </div>
  )
}

// What a mode's word on the status line is followed by: what of the mode
// can differ while it is on.
function modeDetail(editor: Editor): string | undefined {
  const { mode } = editor
  if (mode.name === 'notes' && mode.stacking) return 'stack'
  if (mode.name === 'lyrics') return `verse ${mode.verse}`
  if (mode.name === 'fingers') return fingersDetail(editor)
  if (mode.name === 'measures') return measuresDetail(editor)
  return undefined
}

// The line at the bottom: the mode, what its keys do, where the selection
// is, and anything that needs saying. The mode's word stands in a block of
// the mode's colour and is no key hint, so hiding the hints leaves it.
export function StatusLine(props: { hints: boolean }) {
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const where = { mode, instrument }
  const detail = useEditor(modeDetail)
  const notice = useEditor((editor) => editor.notice)
  // Measures says its measures beside its word.
  const measure = useEditor(({ mode, cursor, selection }) => {
    if (mode.name === 'measures') return undefined
    return mode.name === 'notes' ? cursor.measure : selection?.head.measure
  })
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  const uneven = useEditor(lengthNotice)
  return (
    <footer className="status">
      <strong className="mode">{MODE_WORD[mode]}</strong>
      {detail && <span className="mode-detail">{detail}</span>}
      {props.hints && (
        <span className="hints">
          {hintsIn(where).map(({ keys, does }, index) => (
            <Fragment key={does}>
              {index > 0 && ' · '}
              <kbd>{keys}</kbd> {does}
            </Fragment>
          ))}
        </span>
      )}
      <span className="gap" />
      {notice && (
        <span className="notice" role="status">
          {notice}
        </span>
      )}

      {uneven && <span className="place problem">{uneven}</span>}
      {!uneven && measure !== undefined && (
        <span className="place">
          {numbers[measure] === 0
            ? 'Pickup measure'
            : `Measure ${numbers[measure]} of ${numbers.at(-1)}`}
        </span>
      )}
    </footer>
  )
}
