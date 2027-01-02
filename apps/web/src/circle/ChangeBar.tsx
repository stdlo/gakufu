import { toggleTie } from '@gakufu/core'
import { MenuOpener } from '../CommandMenu.tsx'
import { hasEvent, sameEvent, type Editor } from '../editor.ts'
import { DoneTool } from '../Kit.tsx'
import { FLAT, SHARP } from '../noteTools.tsx'
import { PlayTool } from '../PlayTool.tsx'
import { useEditor } from '../store.ts'
import { Tool, type Run } from '../Tool.tsx'

// Whether the one note that is selected goes on to the same pitch, which a tie
// joins and a slur does not.
function goesOnToItself({ score, selection }: Editor): boolean {
  return (
    selection !== undefined &&
    hasEvent(score, selection.head) &&
    sameEvent(selection.anchor, selection.head) &&
    toggleTie(score, selection.head) !== score
  )
}

function NoteTools({ run }: { run: Run }) {
  const isTie = useEditor(goesOnToItself)
  return (
    <>
      <Tool
        id="flatten"
        run={run}
        glyph={FLAT}
        glyphKind="centred"
        text="Flat"
      />
      <Tool
        id="sharpen"
        run={run}
        glyph={SHARP}
        glyphKind="centred"
        text="Sharp"
      />
      <Tool
        id={isTie ? 'tie' : 'slur'}
        run={run}
        icon="slur"
        text={isTie ? 'Tie' : 'Slur'}
      />
    </>
  )
}

// What stays at the foot while notes or measures are changed by the circle: what
// the circle has no room for and is wanted often, each with its word under its
// sign, and the way out.
export function ChangeBar(props: {
  run: Run
  mode: 'normal' | 'measures'
  piano: boolean
}) {
  const { run, mode } = props
  return (
    <div
      role="toolbar"
      aria-label="Changing the score"
      className="cells signed"
    >
      {mode === 'normal' ? (
        <NoteTools run={run} />
      ) : (
        <MenuOpener place="measure">Measure</MenuOpener>
      )}
      <PlayTool run={run} fromHere hasWord />
      <Tool
        id="piano"
        run={run}
        icon="piano"
        text="Piano"
        pressed={props.piano}
      />
      <DoneTool run={run} />
    </div>
  )
}
