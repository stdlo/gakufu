import { MenuOpener } from '../CommandMenu.tsx'
import { DoneTool, UndoTool } from '../Kit.tsx'
import { PlayTool } from '../PlayTool.tsx'
import { Tool, type Run } from '../Tool.tsx'

// What stays at the foot while notes or measures are changed by the circle: the
// way back, what is pressed again and again, and the way out.
export function ChangeBar(props: {
  run: Run
  mode: 'normal' | 'measures'
  piano: boolean
}) {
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
      <PlayTool run={run} fromHere />
      <Tool id="piano" run={run} icon="piano" pressed={props.piano} />
      <DoneTool run={run} />
    </div>
  )
}
