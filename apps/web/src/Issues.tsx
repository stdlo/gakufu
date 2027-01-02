import { comparedInWords } from './comparing.ts'
import { commandById } from './lookup.ts'
import { useEditor } from './store.ts'
import { issuesOf } from './issues.ts'
import { keepFocus } from './keepFocus.ts'
import { CommandRow, hint, type Run } from './Tool.tsx'

// The way to a score's issues, which says how many there are and is gone when
// there are none.
export function IssueCount(props: {
  run: Run
  count: number
  pressed: boolean
}) {
  const { count } = props
  if (count === 0) return null
  const command = commandById('issues')
  return (
    <button
      className="tool issue-count"
      aria-pressed={props.pressed}
      aria-description={hint(command)}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {count} <span>{count === 1 ? 'issue' : 'issues'}</span>
    </button>
  )
}

// The row of the score's sheet that opens the strip they are gone through in, with
// how many there are.
export function IssuesRow({ run }: { run: Run }) {
  const count = useEditor((editor) => issuesOf(editor.score).length)
  return (
    <CommandRow
      command={commandById('issues')}
      run={run}
      detail={String(count || 'None')}
    />
  )
}

// The row that begins to compare a score with its original page, measure by measure,
// or stops, with how far that has come. A score with no page has none, nor has
// whoever is not offered it.
export function CompareRow({ run }: { run: Run }) {
  const comparing = useEditor((editor) => editor.comparing)
  const count = useEditor((editor) => comparedInWords(editor.score))
  if (!comparing) return null
  return (
    <CommandRow
      command={commandById(comparing === 'on' ? 'stopComparing' : 'compare')}
      run={run}
      detail={count}
    />
  )
}
