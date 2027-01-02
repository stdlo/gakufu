// What writes with two of the tabs: the lengths with Notes, and with Fingers the
// numbers and the letters of the fingers.

import { fingersOf, PLUCKING_FINGERS } from '@gakufu/core'
import { whereOf } from './lookup.ts'
import { DotTool, LengthTools } from './noteTools.tsx'
import { REST } from './pictures.ts'
import { useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// What the next note gets.
export function LengthKeys({ run }: { run: Run }) {
  return (
    <>
      <LengthTools run={run} />
      <DotTool run={run} />
      <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
    </>
  )
}

// The fingers of the staff's instrument: a hand's five on a piano, and on a
// guitar the fretting hand's and then the plucking hand's. None takes off the one
// that a note has.
export function FingerKeys({ run }: { run: Run }) {
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const isOtherSide = useEditor(
    ({ mode }) => mode.name === 'fingers' && mode.otherSide,
  )
  const isGuitar = instrument === 'guitar'
  return (
    <>
      {fingersOf(instrument).map((finger) => (
        <Tool
          key={finger}
          id={`${isGuitar ? 'fret' : 'finger'}-${finger}`}
          run={run}
          symbol={String(finger)}
        />
      ))}
      {isGuitar ? (
        PLUCKING_FINGERS.map((pluck) => (
          <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
        ))
      ) : (
        <Tool
          id="otherSide"
          run={run}
          text="Other side"
          pressed={isOtherSide}
        />
      )}
      <Tool id="noFinger" run={run} text="None" />
    </>
  )
}
