import type { EditingMode } from './editor.ts'
import { useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// What Change says, which is how a finger is told what it touched.
const CHANGE: Record<EditingMode['name'], string> = {
  normal: 'Change',
  notes: 'Change',
  fingers: 'Change the finger',
  lyrics: 'Change the word',
  chords: 'Change the chord',
  measures: 'Change the measure',
}

// What a finger has under the score while viewing, once something on the page
// is touched: what can be done with it. `onChange` is told once Change has
// gone on to changing it.
export function TouchBar(props: { run: Run; onChange: () => void }) {
  const { run } = props
  const touched = useEditor(({ mode }) =>
    mode.name === 'view' ? mode.touched?.name : undefined,
  )
  if (!touched) return null
  return (
    <div
      className="cells signed on-touched"
      role="toolbar"
      aria-label="What was touched"
    >
      <Tool id="playFrom" run={run} icon="play" text="From here" />
      <Tool id="repeat" run={run} icon="repeat" text="Repeat" />
      <Tool id="copy" run={run} icon="copy" text="Copy" />
      <Tool
        id="edit"
        run={(command, answer) => {
          run(command, answer)
          props.onChange()
        }}
        icon="pencil"
        text={CHANGE[touched]}
        isMain
      />
    </div>
  )
}
