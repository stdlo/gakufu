import type { ModeName } from './editor.ts'
import { useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// A step back and one on, side by side wherever they stand.
export function StepTools(props: {
  run: Run
  // The mode they are offered as in, where that is not the one there is.
  goesTo?: ModeName
}) {
  const { run, goesTo } = props
  const canUndo = useEditor((editor) => editor.past.length > 0)
  const canRedo = useEditor((editor) => editor.future.length > 0)
  return (
    <>
      <Tool
        id="undo"
        run={run}
        goesTo={goesTo}
        icon="undo"
        disabled={!canUndo}
      />
      <Tool
        id="redo"
        run={run}
        goesTo={goesTo}
        icon="redo"
        disabled={!canRedo}
      />
    </>
  )
}
