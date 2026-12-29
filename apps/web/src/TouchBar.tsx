import { fingersOf, PLUCKING_FINGERS } from '@gakufu/core'
import { NOTE_CHANGING } from './command.ts'
import { whereOf } from './lookup.ts'
import { isStacking } from './modes.ts'
import { useEditor } from './store.ts'
import { REST, Tool, type Run } from './Tool.tsx'

// The music font's repeat signs at the start and the end.
const REPEAT_SIGNS = '\uE040 \uE041'

// The bar under the score that stands in for a keyboard while editing on
// a touch screen; the stylesheet shows it only there. It holds what a
// keyboard's arrows and Backspace do, where they do it, and a mode's own
// keys: a rest and Stack in Notes, whose letters are the piano's keys above
// it, the fingers in Fingers, and in Measures a chord held longer or
// shorter, the repeat signs, and the endings.
export function TouchBar(props: { run: Run }) {
  const { run } = props
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const stacking = useEditor(isStacking)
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
          <Tool id="selectAll" run={run} text="All" />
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
            {mode !== 'notes' && (
              <>
                <Tool id="octaveUp" run={run} icon="up" symbol="8" />
                <Tool id="octaveDown" run={run} icon="down" symbol="8" />
              </>
            )}
            <Tool id="delete" run={run} icon="erase" />
          </>
        )}
      </div>
    </div>
  )
}
