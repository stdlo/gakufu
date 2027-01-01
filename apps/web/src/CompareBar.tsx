import { isCompared } from '@gakufu/core'
import type { Command } from './command.ts'
import { comparedInWords } from './comparing.ts'
import { measuresCompared } from './editor.ts'
import { commandById } from './lookup.ts'
import { useEditor } from './store.ts'
import { hint, Tool, type Run } from './Tool.tsx'

// The button of the score's part of Options that begins to compare a score with
// its original page, or stops, with how far that has come. A score with no page
// has none, nor has whoever is not offered it.
export function CompareTool({ run }: { run: Run }) {
  const comparing = useEditor((editor) => editor.comparing)
  const count = useEditor((editor) => comparedInWords(editor.score))
  if (!comparing) return null
  const isOn = comparing === 'on'
  const command = commandById(isOn ? 'stopComparing' : 'compare')
  return (
    <button
      className="tool compare-tool"
      aria-pressed={isOn}
      aria-description={hint(command)}
      onClick={() => run(command)}
    >
      <span>Compare with the page</span> <span className="detail">{count}</span>
    </button>
  )
}

// What a score is compared with its page by, under it for every pointer. Each
// button has the same place at every measure, so that a finger can stay over the
// one that ticks and goes on.
export function CompareBar({ run }: { run: Run }) {
  const isTicked = useEditor((editor) =>
    measuresCompared(editor).some((measure) =>
      isCompared(editor.score, measure),
    ),
  )
  // While a measure is mended the keys of these do other things, so the mode
  // that they are offered in is gone to first.
  const its = {
    goesTo: 'view',
    run: (command: Command) => {
      run(commandById('view'))
      run(command)
    },
  } as const
  return (
    <div className="cells comparing" role="toolbar" aria-label="Compare">
      <Tool id="compareBefore" {...its} text="Before" />
      <Tool
        id="takeTickOff"
        {...its}
        text="Take tick off"
        {...(!isTicked && { idle: 'There is no tick here' })}
      />
      <Tool id="sameAsPage" run={run} text="Same as page" isMain />
      <Tool id="compareAfter" {...its} text="After" />
    </div>
  )
}
