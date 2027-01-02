import { useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// A step back and one on, side by side wherever they stand.
export function StepTools(props: { run: Run }) {
  const { run } = props
  const canUndo = useEditor((editor) => editor.past.length > 0)
  const canRedo = useEditor((editor) => editor.future.length > 0)
  return (
    <>
      <Tool id="undo" run={run} icon="undo" disabled={!canUndo} />
      <Tool id="redo" run={run} icon="redo" disabled={!canRedo} />
    </>
  )
}
