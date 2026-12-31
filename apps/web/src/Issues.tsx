import { useEffect, useRef } from 'react'
import {
  currentIssue,
  fixesFor,
  NO_ISSUES,
  tagClass,
  TAGS,
} from './issueActions.ts'
import type { KeptReport } from './db.ts'
import type { Side } from './desk.ts'
import type { Editor } from './editor.ts'
import { useInSight } from './inSight.ts'
import { ImportedItems } from './ImportedItems.tsx'
import { commandById } from './lookup.ts'
import { turnSource, turnToScore, useSource } from './source.ts'
import { useEditor } from './store.ts'
import { issuesOf, type Issue } from './issues.ts'
import { keepFocus } from './keepFocus.ts'
import { hint, type Run } from './Tool.tsx'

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
      title={hint(command)}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {count} <span>{count === 1 ? 'issue' : 'issues'}</span>
    </button>
  )
}

// The line of “This score” that opens the list, with how many issues there are.
export function IssuesLine(props: { run: Run; pressed: boolean }) {
  const count = useEditor((editor) => issuesOf(editor.score).length)
  const command = commandById('issues')
  return (
    <div className="actions">
      <button
        className="tool issues-line"
        aria-pressed={props.pressed}
        title={hint(command)}
        onClick={() => props.run(command)}
      >
        <span>Issues</span> <span className="detail">{count || 'None'}</span>
      </button>
    </div>
  )
}

// Brings the line of the issue looked at into sight with its buttons, or, in a list too
// low for all of it, what the line says.
function showLine(lines: HTMLElement): void {
  const line = lines.querySelector('[aria-current]')
  line?.scrollIntoView({ block: 'nearest' })
  line?.querySelector('.issue-line')?.scrollIntoView({ block: 'nearest' })
}

// Everything in the score that may be wrong, beside the score, in the order
// of the music. A press on a line goes to its measure, and the line of the one
// looked at has under it what can be done about it, and is kept in sight. What
// an import left out or changed is folded under the list, since nothing there
// is left to do. On a screen too small for the score and the original pages
// at once, “Original” gives the one the other's place; the score has it when
// the list opens. A button there works while viewing too, and turns editing on.
export function IssuesPanel(props: {
  // The edge of the screen it is at, and whether something is over it there.
  at: Side | 'top' | undefined
  isUnder: boolean
  // What came of the score's import, for one that was imported.
  report: KeptReport | undefined
  onGo: (issue: Issue) => void
  // Changes the score by a button for what can be done.
  onFix: (fix: (editor: Editor) => Editor) => void
  onClose: () => void
}) {
  const score = useEditor((editor) => editor.score)
  const list = issuesOf(score)
  const current = useEditor(currentIssue)
  const source = useSource()
  const lines = useRef<HTMLDivElement>(null)
  useInSight(lines, showLine, current?.key)
  useEffect(turnToScore, [])

  return (
    <aside
      className="side issues"
      aria-label="Issues"
      data-help="issues"
      data-at={props.at}
      data-under={props.isUnder || undefined}
    >
      <header>
        <h2>Issues</h2>
        {source && (
          <button
            className="original"
            aria-pressed={source.isInFront}
            onPointerDown={keepFocus}
            onClick={turnSource}
          >
            Original
          </button>
        )}
        <button onPointerDown={keepFocus} onClick={props.onClose}>
          Close
        </button>
      </header>
      <div className="lines" ref={lines}>
        {list.length === 0 ? (
          <p>{NO_ISSUES}</p>
        ) : (
          <ol>
            {list.map((issue) => (
              <li
                key={issue.key}
                aria-current={issue === current ? 'true' : undefined}
              >
                <button
                  className="issue-line"
                  onPointerDown={keepFocus}
                  onClick={() => props.onGo(issue)}
                >
                  <span className={tagClass(issue.kind)}>
                    {TAGS[issue.kind]}
                  </span>
                  {issue.says}
                </button>
                {issue === current && (
                  <div className="fixes">
                    {fixesFor(issue, score).map(({ label, does }) => (
                      <button
                        key={label}
                        onPointerDown={keepFocus}
                        onClick={() => props.onFix(does)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        {props.report && (
          <details className="imported">
            <summary>Import report</summary>
            <ImportedItems
              items={props.report.items}
              numbers={props.report.numbers}
            />
          </details>
        )}
      </div>
    </aside>
  )
}
