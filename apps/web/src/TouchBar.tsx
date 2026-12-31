import type { EditingMode } from './editor.ts'
import { useEditor } from './store.ts'
import { BackLink, type Back } from './BackLink.tsx'
import { ThisScoreOpener } from './Bars.tsx'
import { issuesOf } from './issues.ts'
import { IssueCount } from './Issues.tsx'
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

// What a finger has under the score while viewing: back, Play, the fingers,
// and the score's menu, and besides, only while it has issues, the way to
// those. Over them, once something on the page is touched, is what
// can be done with it.
export function TouchBar(props: {
  run: Run
  back: Back
  playing: boolean
  sidePanel: boolean
  issues: boolean
}) {
  const { run } = props
  const left = useEditor((editor) => issuesOf(editor.score).length)
  const touched = useEditor(({ mode }) =>
    mode.name === 'view' ? mode.touched?.name : undefined,
  )
  return (
    <>
      {touched && (
        <div className="cells" role="toolbar" aria-label="What was touched">
          <Tool id="playFrom" run={run} icon="play" text="From here" />
          <Tool id="repeat" run={run} icon="repeat" text="Repeat" />
          <Tool id="edit" run={run} icon="pencil" text={CHANGE[touched]} />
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
        <IssueCount run={run} count={left} pressed={props.issues} />
      </div>
    </>
  )
}
