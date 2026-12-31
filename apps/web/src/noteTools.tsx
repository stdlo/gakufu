// The lengths, the dot, and the signs of the music font that the bars for a
// mouse, the kits for a finger, and the circle have.

import { eventAt, type Duration, type DurationBase } from '@gakufu/core'
import { useEditor } from './store.ts'
import { Tool } from './Tool.tsx'

// Each length's note in the music font.
export const LENGTH_GLYPH: Record<DurationBase, string> = {
  '64th': '\uE1DD',
  '32nd': '\uE1DB',
  '16th': '\uE1D9',
  eighth: '\uE1D7',
  quarter: '\uE1D5',
  half: '\uE1D3',
  whole: '\uE1D2',
}

export const DOT = '\uE1E7'
export const SHARP = '\uE262'
export const FLAT = '\uE260'
export const REST = '\uE4E5'
// The repeat signs at the start and the end.
export const REPEAT_SIGNS = '\uE040 \uE041'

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

export function LengthTools(props: NoteTool & { bases: DurationBase[] }) {
  const { base: shown } = useShownLength()
  return props.bases.map((base) => (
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
