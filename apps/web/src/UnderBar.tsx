import { fingersOf, PLUCKING_FINGERS, STEPS } from '@gakufu/core'
import { pickNeeds } from './chordNotes.ts'
import { NOTE_CHANGING } from './command.ts'
import { NOTHING_COPIED, NOTHING_SELECTED } from './clipboard.ts'
import { MenuOpener } from './CommandMenu.tsx'
import { whereOf } from './lookup.ts'
import { holdsSelecting, pickedNote } from './editor.ts'
import { isStacking } from './modes.ts'
import { useEditor } from './store.ts'
import { REST, Tool, type Run } from './Tool.tsx'

// The music font's repeat signs at the start and the end.
const REPEAT_SIGNS = '\uE040 \uE041'

// The bar under the score, which does to the selection what a keyboard's
// keys do, for a finger or a mouse: it goes from note to note, moves the
// selected notes, deletes, copies, and pastes them, where the mode does,
// holds selecting on, picks one note of a chord, opens what can be done to
// their rests, and holds a mode's own keys: the letters, a rest, and Stack in Notes, the fingers in Fingers, and in Measures
// a chord held longer or shorter, the repeat signs, and the endings. The
// letters are for a mouse: a finger has the piano's keys above the bar. In
// Lyrics it has what a phone's keyboard has no key for: the hyphen that
// carries a word on, the verses, a verse's words moved a note, and the
// verses as text.
export function UnderBar(props: { run: Run }) {
  const { run } = props
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const stacking = useEditor(isStacking)
  const selecting = useEditor(holdsSelecting)
  const isOneNote = useEditor((editor) => pickedNote(editor) !== undefined)
  const noChord = useEditor(pickNeeds)
  const oneNote = (
    <Tool
      id="pickDown"
      run={run}
      text="One note"
      pressed={isOneNote}
      idle={noChord}
    />
  )
  const otherSide = useEditor(
    (editor) => editor.mode.name === 'fingers' && editor.mode.otherSide,
  )
  const fingering = mode === 'fingers' && instrument !== 'recorder'
  // In Measures the arrows go from measure to measure, as its keys do.
  // In Lyrics they go from one note that takes a word to the next, and
  // keep what the box has.
  const arrows = {
    measures: ['previousMeasure', 'nextMeasure'],
    lyrics: ['textBack', 'wordsOn'],
  }
  const [back = 'previous', on = 'next'] =
    mode === 'measures' || mode === 'lyrics' ? arrows[mode] : []
  const named = mode === 'lyrics' ? ['Previous note', 'Next note'] : []
  const isSelected = useEditor((editor) => editor.selection !== undefined)
  const isCopied = useEditor((editor) => editor.clipboard.length > 0)
  const noSelection = isSelected ? undefined : NOTHING_SELECTED
  const copying = (
    <>
      <Tool id="copy" run={run} text="Copy" idle={noSelection} />
      <Tool id="cut" run={run} text="Cut" idle={noSelection} />
      <Tool
        id="paste"
        run={run}
        text="Paste"
        idle={isCopied ? undefined : NOTHING_COPIED}
      />
    </>
  )
  return (
    <div className="bar under" role="toolbar" aria-label="Notes">
      {mode === 'notes' && (
        <div className="keys for-mouse">
          {STEPS.map((step) => (
            <Tool key={step} id={`note-${step}`} run={run} symbol={step} />
          ))}
        </div>
      )}
      {mode === 'notes' && (
        <div className="keys">
          {oneNote}
          {copying}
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
          <Tool id="holdLonger" run={run} text="Longer" />
          <Tool id="holdShorter" run={run} text="Shorter" />
          <Tool id="repeats" run={run} glyph={REPEAT_SIGNS} />
          <Tool id="firstEnding" run={run} symbol="1." />
          <Tool id="secondEnding" run={run} symbol="2." />
        </div>
      )}
      {(mode === 'normal' || mode === 'measures') && (
        <div className="keys">
          {/* From Normal it changes the mode, so there it says so, and a
              finger, which has less room, goes by “Measures” and “All”. */}
          {mode === 'measures' ? (
            <Tool id="selectAll" run={run} text="All" />
          ) : (
            <div className="for-mouse">
              <Tool id="selectAll" run={run} text="Measures: all" />
            </div>
          )}
          {mode === 'normal' && oneNote}
          <Tool id="select" run={run} text="Select" pressed={selecting} />
          {copying}
          {mode === 'normal' && (
            <Tool id="addAbove" run={run} text="Add note" />
          )}
          <MenuOpener place="rests">Rests</MenuOpener>
        </div>
      )}
      {mode === 'lyrics' && (
        <div className="keys">
          <Tool id="previousVerse" run={run} icon="up" label="Previous verse" />
          <Tool id="nextVerse" run={run} icon="down" label="Next verse" />
          <Tool id="wordsEarlier" run={run} text="Earlier" />
          <Tool id="wordsLater" run={run} text="Later" />
          <Tool id="verseText" run={run} text="As text" />
        </div>
      )}
      <div className="keys">
        {mode === 'lyrics' && <Tool id="carryOn" run={run} symbol="-" />}
        {fingering &&
          instrument === 'guitar' &&
          PLUCKING_FINGERS.map((pluck) => (
            <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
          ))}
        <Tool id={back} run={run} icon="left" label={named[0]} />
        <Tool id={on} run={run} icon="right" label={named[1]} />
        {fingering && <Tool id="removeFingers" run={run} icon="erase" />}
        {mode === 'notes' && (
          <>
            <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
            <Tool id="stacking" run={run} text="Stack" pressed={stacking} />
          </>
        )}
        {NOTE_CHANGING.includes(mode) && (
          <>
            <Tool id="up" run={run} icon="up" />
            <Tool id="down" run={run} icon="down" />
            {/* In Notes a finger has the piano's keys for the octave, and
                its row is full. */}
            <div className={mode === 'notes' ? 'octaves for-mouse' : 'octaves'}>
              <Tool id="octaveUp" run={run} icon="up" symbol="8" />
              <Tool id="octaveDown" run={run} icon="down" symbol="8" />
            </div>
            <Tool id="delete" run={run} icon="erase" />
          </>
        )}
      </div>
    </div>
  )
}
