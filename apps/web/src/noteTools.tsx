// The lengths and the dot, that the bars for a mouse and the keyboard for a finger
// have.

import { eventAt, type Duration, type DurationBase } from '@gakufu/core'
import { DOT, LENGTH_GLYPH } from './pictures.ts'
import { useEditor } from './store.ts'
import { Tool } from './Tool.tsx'

// From the shortest, wherever they stand.
const LENGTHS: DurationBase[] = ['16th', 'eighth', 'quarter', 'half', 'whole']

// The length shown pressed: the selected note's own, or in Notes the one the
// next note gets.
function useShownLength(): Duration {
  return useEditor((editor) => {
    const only =
      editor.mode.name === 'normal' &&
      editor.selection?.anchor === editor.selection?.head
        ? editor.selection?.head
        : undefined
    return only ? eventAt(editor.score, only).duration : editor.duration
  })
}

type NoteTool = Pick<Parameters<typeof Tool>[0], 'run' | 'goesTo'>

export function LengthTools(props: NoteTool) {
  const { base: shown } = useShownLength()
  return LENGTHS.map((base) => (
    <Tool
      key={base}
      id={`length-${base}`}
      run={props.run}
      goesTo={props.goesTo}
      glyph={LENGTH_GLYPH[base]}
      pressed={shown === base}
    />
  ))
}

export function DotTool(props: NoteTool) {
  const { dots } = useShownLength()
  return (
    <Tool
      id="dot"
      run={props.run}
      goesTo={props.goesTo}
      glyph={DOT}
      glyphKind="small"
      pressed={dots > 0}
    />
  )
}
