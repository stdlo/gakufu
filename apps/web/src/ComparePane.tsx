import { isCompared, measureNumbers, type Score } from '@gakufu/core'
import { useState } from 'react'
import { closeUp, onPages } from './closeUp.ts'
import { compareSpan, comparedInWords } from './comparing.ts'
import type { Side } from './desk.ts'
import { selectedSpan, type Editor } from './editor.ts'
import { currentIssue, fixesFor, tagClass, TAGS } from './issueActions.ts'
import type { Issue } from './issues.ts'
import { keepFocus } from './keepFocus.ts'
import type { OpenSource } from './source.ts'
import { SourcePage } from './SourcePage.tsx'
import { update, useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

type Span = { from: number; to: number }

// The measure of the score whose place on the page is under a pointer.
function measureUnder(
  score: Score,
  { clientX, clientY }: React.PointerEvent,
): number | undefined {
  const place = document
    .elementFromPoint(clientX, clientY)
    ?.closest<HTMLElement>('.close-up [data-measure]')
  if (!place) return undefined
  const recognized = Number(place.dataset.measure)
  const index = score.measures.findIndex(
    (meta) => meta.recognized === recognized,
  )
  return index === -1 ? undefined : index
}

function nameOf(numbers: number[], measures: number[]): string {
  const [first = 0] = measures
  const last = measures.at(-1) ?? first
  if (first !== last) return `Measures ${numbers[first]}–${numbers[last]}`
  return numbers[first] === 0 ? 'Pickup measure' : `Measure ${numbers[first]}`
}

// What is in doubt in the measure that is compared, with what can be done about
// it, so that nobody has to look for it in the list of issues.
function IssueHere(props: {
  issue: Issue
  score: Score
  onFix: (fix: (editor: Editor) => Editor) => void
}) {
  const { issue, score } = props
  return (
    <div className="issue-here">
      <span className={tagClass(issue.kind)}>{TAGS[issue.kind]}</span>
      <span className="says">{issue.says}</span>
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
    </div>
  )
}

// The original page at the measures that are compared, as large as there is room
// for, over the score, which has them marked too. A press on another measure
// goes to it, and a finger or a mouse drawn over several has all of them
// compared at once, as a press with Shift has those up to it.
export function ComparePane(props: {
  source: OpenSource
  // The edge of the screen it is at.
  at: Side | 'top' | undefined
  run: Run
  // Changes the score by a button for what can be done about an issue.
  onFix: (fix: (editor: Editor) => Editor) => void
}) {
  const { source, at, run, onFix } = props
  const score = useEditor((editor) => editor.score)
  const first = useEditor((editor) => selectedSpan(editor).first)
  const last = useEditor((editor) => selectedSpan(editor).last)
  const issue = useEditor(currentIssue)
  // What a pointer is being drawn over. The page moves once it is lifted.
  const [drawn, setDrawn] = useState<Span>()
  const measures = [...score.measures.keys()].slice(first, last + 1)
  const place = onPages(score, source.layout, measures)
  const page = place && source.layout.pages[place.page]
  const isTicked = measures.every((measure) => isCompared(score, measure))
  const ticked = new Set(
    score.measures.flatMap(({ recognized }, measure) =>
      isCompared(score, measure) ? [recognized] : [],
    ),
  )
  const [from, to] = drawn
    ? [Math.min(drawn.from, drawn.to), Math.max(drawn.from, drawn.to)]
    : [first, last]
  const marked = new Set(
    score.measures.slice(from, to + 1).map(({ recognized }) => recognized),
  )

  function begin(event: React.PointerEvent) {
    const measure = measureUnder(score, event)
    if (measure === undefined || !event.isPrimary) return
    event.preventDefault()
    // What the pointer is drawn off to hears nothing of it.
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrawn({ from: event.shiftKey ? first : measure, to: measure })
  }
  function draw(event: React.PointerEvent) {
    const measure = drawn && measureUnder(score, event)
    if (measure === undefined || measure === drawn?.to) return
    setDrawn((span) => span && { ...span, to: measure })
  }
  function end() {
    if (!drawn) return
    setDrawn(undefined)
    update((editor) => compareSpan(editor, drawn.from, drawn.to))
  }

  return (
    <aside
      className="compare"
      aria-label="Compare with the page"
      data-help="comparing"
      data-at={at}
    >
      <header>
        <h2 aria-live="polite">
          {nameOf(measureNumbers(score.measures), measures)}
        </h2>
        {isTicked && <span className="ticked">✓ Compared</span>}
        <span className="detail">{comparedInWords(score)}</span>
        {issue && <IssueHere issue={issue} score={score} onFix={onFix} />}
        <Tool id="stopComparing" run={run} text="Close" />
      </header>
      <div
        className="close-up"
        onPointerDown={begin}
        onPointerMove={draw}
        onPointerUp={end}
        onPointerCancel={() => setDrawn(undefined)}
      >
        {place && page && (
          <SourcePage
            page={page}
            url={source.urls[place.page]}
            number={place.page + 1}
            style={closeUp(page, place.boxes)}
            shows={({ measure }) => ({
              className:
                place.isTheirs && marked.has(measure) ? 'current' : undefined,
              holds: ticked.has(measure) && <span className="tick">✓</span>,
            })}
          />
        )}
        {!place?.isTheirs && (
          <p className="notice">This measure was not found on the page.</p>
        )}
      </div>
    </aside>
  )
}
