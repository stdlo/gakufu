import { fingersOf, PLUCKING_FINGERS, type DurationBase } from '@gakufu/core'
import { useState } from 'react'
import { MenuOpener } from './CommandMenu.tsx'
import { partAtSelection, type ModeName } from './editor.ts'
import { Icon } from './icons.tsx'
import { whereOf } from './lookup.ts'
import { isStacking } from './modes.ts'
import {
  DotTool,
  FLAT,
  LengthTools,
  REPEAT_SIGNS,
  REST,
  SHARP,
} from './noteTools.tsx'
import { usePlaying } from './playback.ts'
import { PlusSheet } from './PlusSheet.tsx'
import { useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'
import { Tool, type Run } from './Tool.tsx'

const LENGTHS: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th']
// A note is seldom made a whole one, which “+” has for it.
const LENGTHS_OF_A_NOTE = LENGTHS.filter((base) => base !== 'whole')

export function UndoTool(props: { run: Run }) {
  const canUndo = useEditor((editor) => editor.past.length > 0)
  return <Tool id="undo" run={props.run} icon="undo" disabled={!canUndo} />
}

export function DoneTool(props: { run: Run }) {
  return <Tool id="view" run={props.run} text="Done" isMain />
}

// Plays from what is being changed, to hear what was done to it, and stops.
export function HearTool(props: { run: Run }) {
  const playing = usePlaying()
  return (
    <Tool
      id={playing ? 'play' : 'playFrom'}
      run={props.run}
      icon={playing ? 'pause' : 'play'}
      label={playing ? 'Pause' : 'From here'}
    />
  )
}

// What a finger changes the selected notes with.
function NoteKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  return (
    <div className="cells kit sevens">
      <LengthTools run={run} bases={LENGTHS_OF_A_NOTE} />
      <DotTool run={run} />
      <HearTool run={run} />
      {props.plus}
      <Tool id="up" run={run} icon="up" />
      <Tool id="down" run={run} icon="down" />
      <Tool id="sharpen" run={run} glyph={SHARP} glyphKind="centred" />
      <Tool id="flatten" run={run} glyph={FLAT} glyphKind="centred" />
      <Tool id="delete" run={run} icon="erase" />
      <UndoTool run={run} />
      <DoneTool run={run} />
    </div>
  )
}

// What a finger writes notes with, over and under the piano's keys or, where
// one row holds all of it, over them. A tap on the page goes back to a note, so
// only the way on, which a chord is ended with, has a button.
function WritingKit(props: {
  run: Run
  plus: React.ReactNode
  piano: React.ReactNode
}) {
  const { run } = props
  const stacking = useEditor(isStacking)
  return (
    <div className="writing">
      <div className="cells">
        <LengthTools run={run} bases={LENGTHS} />
        <DotTool run={run} />
        <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
      </div>
      {props.piano}
      <div className="cells">
        <Tool id="next" run={run} icon="right" />
        <Tool id="delete" run={run} icon="erase" />
        <UndoTool run={run} />
        <Tool id="stacking" run={run} text="Chord" pressed={stacking} />
        {props.plus}
        <DoneTool run={run} />
      </div>
    </div>
  )
}

// The fingers of the staff's instrument: a hand's five on a piano, and on a
// guitar the fretting hand's and then the plucking hand's. A finger pressed on
// a note takes the place of the one it has, so taking one off is in “+”.
function FingersKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const isGuitar = instrument === 'guitar'
  return (
    <div className={isGuitar ? 'cells kit sevens' : 'cells kit fives'}>
      {fingersOf(instrument).map((finger) => (
        <Tool
          key={finger}
          id={`${isGuitar ? 'fret' : 'finger'}-${finger}`}
          run={run}
          symbol={String(finger)}
        />
      ))}
      {isGuitar &&
        PLUCKING_FINGERS.map((pluck) => (
          <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
        ))}
      <Tool id="previous" run={run} icon="left" />
      <Tool id="next" run={run} icon="right" />
      <UndoTool run={run} />
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

// What goes with the box a word is typed in: the notes on either side, and
// the hyphen, which a phone's keyboard has on another page of its keys.
function WordKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  return (
    <div className="cells">
      <Tool id="textBack" run={run} icon="left" label="Previous note" />
      <Tool id="wordsOn" run={run} icon="right" label="Next note" />
      <Tool id="carryOn" run={run} symbol="-" />
      <Tool id="verseText" run={run} text="As text" />
      <UndoTool run={run} />
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

function ChordNameKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  return (
    <div className="cells">
      <Tool id="previous" run={run} icon="left" />
      <Tool id="next" run={run} icon="right" />
      <UndoTool run={run} />
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

function MeasureKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  const staves = useEditor(
    ({ score, ...editor }) =>
      score.parts[partAtSelection({ score, ...editor })]?.staves.length ?? 1,
  )
  const isBoth = useEditor(
    ({ mode }) => mode.name === 'measures' && mode.staves === 'part',
  )
  return (
    <div className="cells kit fives">
      <Tool id="addMeasure" run={run} text="Add" />
      <Tool id="deleteMeasures" run={run} text="Delete" />
      <Tool id="copy" run={run} text="Copy" />
      <Tool id="paste" run={run} text="Paste" />
      <Tool id="repeats" run={run} glyph={REPEAT_SIGNS} />
      <MenuOpener place="measure">Measure</MenuOpener>
      {staves > 1 && (
        <Tool id="staves" run={run} text="Both staves" pressed={isBoth} />
      )}
      <UndoTool run={run} />
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

// What a finger changes the score with, at the foot of the screen: the tools
// for what was touched, each in one place, with Done at the end. The mode
// says which, and by touch its name is never read. “+” has the rest.
export function Kit(props: {
  run: Run
  mode: Exclude<ModeName, 'view'>
  // The piano's keys, where they are shown.
  piano: React.ReactNode
}) {
  const { mode, run } = props
  const [isAdding, setAdding] = useState(false)
  const plus = (
    <button
      className="tool"
      aria-label="More to put on or do"
      title="More to put on or do"
      aria-expanded={isAdding}
      onPointerDown={keepFocus}
      onClick={() => setAdding(true)}
    >
      <Icon name="plus" />
    </button>
  )
  const kits = {
    normal: <NoteKit run={run} plus={plus} />,
    fingers: <FingersKit run={run} plus={plus} />,
    lyrics: <WordKit run={run} plus={plus} />,
    chords: <ChordNameKit run={run} plus={plus} />,
    measures: <MeasureKit run={run} plus={plus} />,
  }
  return (
    <div role="toolbar" aria-label="Changing the score">
      {isAdding && <PlusSheet run={run} onClose={() => setAdding(false)} />}
      {mode === 'notes' ? (
        <WritingKit run={run} plus={plus} piano={props.piano} />
      ) : (
        <>
          {props.piano}
          {kits[mode]}
        </>
      )}
    </div>
  )
}
