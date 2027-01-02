import { fingersOf, PLUCKING_FINGERS, type DurationBase } from '@gakufu/core'
import { useState } from 'react'
import type { KitMode } from './command.ts'
import type { ModeName } from './editor.ts'
import { Icon } from './icons.tsx'
import { whereOf } from './lookup.ts'
import { isStacking } from './modes.ts'
import { DotTool, LengthTools } from './noteTools.tsx'
import { REST } from './pictures.ts'
import { PlusSheet } from './PlusSheet.tsx'
import { useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'
import { Tool, type Run } from './Tool.tsx'

const LENGTHS: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th']

function DoneTool(props: { run: Run }) {
  return <Tool id="view" run={props.run} text="Done" isMain />
}

// What a finger writes notes with, under the piano, which has the lengths, or
// without it under a guitar's neck. A tap on the page goes back to a note, so
// only the way on, which a chord is ended with, has a button.
function WritingKit(props: {
  run: Run
  plus: React.ReactNode
  hasPiano: boolean
}) {
  const { run } = props
  const stacking = useEditor(isStacking)
  return (
    <div className={props.hasPiano ? 'writing' : 'writing with-lengths'}>
      {!props.hasPiano && (
        <div className="cells">
          <LengthTools run={run} bases={LENGTHS} />
          <DotTool run={run} />
          <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
        </div>
      )}
      <div className="cells">
        <Tool id="next" run={run} icon="right" />
        <Tool id="delete" run={run} icon="erase" />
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
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

// What goes with the box a word is typed in: the notes on either side, the
// hyphen, which a phone's keyboard has on another page of its keys, and a
// space in the word, since the keyboard's own goes to the next note.
function WordKit(props: { run: Run; plus: React.ReactNode }) {
  const { run } = props
  return (
    <div className="cells">
      <Tool id="textBack" run={run} icon="left" label="Previous note" />
      <Tool id="wordsOn" run={run} icon="right" label="Next note" />
      <Tool id="carryOn" run={run} symbol="-" />
      <Tool id="wordSpace" run={run} text="Space" />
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
      {props.plus}
      <DoneTool run={run} />
    </div>
  )
}

export function isKitMode(mode: ModeName): mode is KitMode {
  return ['notes', 'fingers', 'lyrics', 'chords'].includes(mode)
}

// What a finger writes with, at the foot of the screen: the tools for what was
// begun or touched, each in one place, with Done at the end. The mode
// says which, and by touch its name is never read. “+” has the rest.
export function Kit(props: {
  run: Run
  mode: KitMode
  // Whether the piano is shown, over it or floating.
  hasPiano: boolean
}) {
  const { mode, run } = props
  const [isAdding, setAdding] = useState(false)
  const plus = (
    <button
      className="tool"
      aria-label="More to put on or do"
      aria-expanded={isAdding}
      onPointerDown={keepFocus}
      onClick={() => setAdding(true)}
    >
      <Icon name="plus" />
    </button>
  )
  const kits = {
    fingers: <FingersKit run={run} plus={plus} />,
    lyrics: <WordKit run={run} plus={plus} />,
    chords: <ChordNameKit run={run} plus={plus} />,
  }
  return (
    <div role="toolbar" aria-label="Changing the score">
      {isAdding && <PlusSheet run={run} onClose={() => setAdding(false)} />}
      {mode === 'notes' ? (
        <WritingKit run={run} plus={plus} hasPiano={props.hasPiano} />
      ) : (
        kits[mode]
      )}
    </div>
  )
}
