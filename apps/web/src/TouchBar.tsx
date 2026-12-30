import { useEditor } from './store.ts'
import { BackLink, ThisScoreOpener, type Back } from './Bars.tsx'
import { toCheck } from './toCheck.ts'
import { ToCheckCount } from './ToCheck.tsx'
import { Tool, type Run } from './Tool.tsx'

// What a finger has under the score while viewing: back, Play, the fingers,
// and the score's menu, and besides, only while something is left to check,
// the way to that. Over them, once something on the page is touched, is what
// can be done with it.
export function TouchBar(props: {
  run: Run
  back: Back
  playing: boolean
  sidePanel: boolean
  checks: boolean
}) {
  const { run } = props
  const left = useEditor((editor) => toCheck(editor.score).length)
  const isTouched = useEditor(
    ({ mode }) => mode.name === 'view' && mode.touched !== undefined,
  )
  return (
    <>
      {isTouched && (
        <div className="cells" role="toolbar" aria-label="What was touched">
          <Tool id="playFrom" run={run} icon="play" text="From here" />
          <Tool id="edit" run={run} icon="pencil" text="Change" />
        </div>
      )}
      <div className="cells" role="toolbar" aria-label="Score">
        <BackLink back={props.back} />
        <Tool
          id="play"
          run={run}
          icon={props.playing ? 'pause' : 'play'}
          label={props.playing ? 'Pause' : 'Play'}
        />
        <Tool
          id="panel"
          run={run}
          icon="panel"
          label="Fingering"
          pressed={props.sidePanel}
        />
        <ThisScoreOpener isNamed={false} />
        <ToCheckCount run={run} count={left} pressed={props.checks} />
      </div>
    </>
  )
}
