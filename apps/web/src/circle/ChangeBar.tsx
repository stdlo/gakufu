import { MenuOpener } from '../CommandMenu.tsx'
import { DoneTool, HearTool, UndoTool } from '../Kit.tsx'
import { Tool, type Run } from '../Tool.tsx'

// What stays at the foot while notes or measures are changed by the circle: the
// way back, what is pressed again and again, and the way out.
export function ChangeBar(props: { run: Run; mode: 'normal' | 'measures' }) {
  const { run, mode } = props
  return (
    <div role="toolbar" aria-label="Changing the score" className="cells">
      <UndoTool run={run} />
      {mode === 'normal' ? (
        <>
          <Tool id="down" run={run} icon="down" />
          <Tool id="up" run={run} icon="up" />
        </>
      ) : (
        <MenuOpener place="measure">Measure</MenuOpener>
      )}
      <HearTool run={run} />
      <DoneTool run={run} />
    </div>
  )
}
