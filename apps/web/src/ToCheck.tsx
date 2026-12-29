import { useEffect, useRef } from 'react'
import {
  currentCheck,
  fixesFor,
  NOTHING_LEFT,
  tagClass,
  TAGS,
} from './checking.ts'
import type { KeptReport } from './db.ts'
import { VIEW_ONLY, type Editor } from './editor.ts'
import { HelpAt } from './HelpAt.tsx'
import { ImportedItems } from './ImportedItems.tsx'
import { commandById } from './lookup.ts'
import { inWords } from './pointer.ts'
import { useEditor } from './store.ts'
import { toCheck, type Check } from './toCheck.ts'
import { hint, keepFocus, type Run } from './Tool.tsx'

// The way in to what is left to check, which says how many there are and is
// gone when there are none.
export function ToCheckCount(props: { run: Run; pressed: boolean }) {
  const count = useEditor((editor) => toCheck(editor.score).length)
  if (count === 0) return null
  const command = commandById('toCheck')
  return (
    <button
      className="tool to-check"
      aria-pressed={props.pressed}
      title={hint(command)}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {count}{' '}
      <span>
        <span className="to">to </span>check
      </span>
    </button>
  )
}

// Everything in the score that may be wrong, beside the score, in the order
// of the music. A press on a line goes to its measure, and the line being
// checked has under it what can be done about it. What an import left out or
// changed is folded under the list, since nothing there is left to do.
export function ToCheckPanel(props: {
  // What came of the score's import, for one that was imported.
  report: KeptReport | undefined
  onGo: (check: Check) => void
  // Changes the score by a button for what can be done.
  onFix: (fix: (editor: Editor) => Editor) => void
  onClose: () => void
}) {
  const score = useEditor((editor) => editor.score)
  const list = toCheck(score)
  const current = useEditor(currentCheck)
  const viewing = useEditor((editor) => editor.mode.name === 'view')
  const line = useRef<HTMLLIElement>(null)

  useEffect(() => {
    line.current?.scrollIntoView({ block: 'nearest' })
  }, [current?.key])

  return (
    <aside className="side check-list" aria-label="To check">
      <header>
        <h2>To check</h2>
        <HelpAt topic="checking" />
        <button onPointerDown={keepFocus} onClick={props.onClose}>
          Close
        </button>
      </header>
      {list.length === 0 ? (
        <p>{NOTHING_LEFT}</p>
      ) : (
        <ol>
          {list.map((check) => (
            <li
              key={check.key}
              ref={check === current ? line : undefined}
              aria-current={check === current ? 'true' : undefined}
            >
              <button
                className="check-line"
                onPointerDown={keepFocus}
                onClick={() => props.onGo(check)}
              >
                <span className={tagClass(check.kind)}>{TAGS[check.kind]}</span>
                {check.says}
              </button>
              {check === current && (
                <div className="fixes">
                  {fixesFor(check, score).map(({ label, does }) => (
                    <button
                      key={label}
                      disabled={viewing}
                      onPointerDown={keepFocus}
                      onClick={() => props.onFix(does)}
                    >
                      {label}
                    </button>
                  ))}
                  {viewing && <p className="said">{inWords(VIEW_ONLY)}</p>}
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
    </aside>
  )
}
