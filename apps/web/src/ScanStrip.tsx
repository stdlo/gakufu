import { isCompared, measureNumbers } from '@gakufu/core'
import { closeUp, onPages } from './closeUp.ts'
import type { Command } from './command.ts'
import { comparedInWords } from './comparing.ts'
import { selectedSpan, type Editor } from './editor.ts'
import {
  currentIssue,
  fixesFor,
  passIssue,
  tagClass,
  TAGS,
} from './issueActions.ts'
import { issuesOf } from './issues.ts'
import { keepFocus } from './keepFocus.ts'
import { commandById } from './lookup.ts'
import { toggleSourceShown, useSource, type OpenSource } from './source.ts'
import { SourcePage } from './SourcePage.tsx'
import { useEditor } from './store.ts'
import { hint, type Run } from './Tool.tsx'

function nameOf(numbers: number[], measures: number[]): string {
  const [first = 0] = measures
  const last = measures.at(-1) ?? first
  if (first !== last) return `Measures ${numbers[first]}–${numbers[last]}`
  return numbers[first] === 0 ? 'Pickup measure' : `Measure ${numbers[first]}`
}

function howMany(count: number): string {
  if (count === 0) return 'Nothing is in doubt.'
  return count === 1 ? '1 issue is left.' : `${count} issues are left.`
}

// The line of the scan that these measures were read from, as large as there is
// room for. A press on it opens the whole page.
function LineOfScan(props: { source: OpenSource; measures: number[] }) {
  const { source, measures } = props
  const score = useEditor((editor) => editor.score)
  const place = onPages(score, source.layout, measures)
  const page = place && source.layout.pages[place.page]
  const readAs = (wanted: (measure: number) => boolean) =>
    new Set(
      score.measures.flatMap(({ recognized }, measure) =>
        wanted(measure) ? [recognized] : [],
      ),
    )
  const marked = readAs((measure) => measures.includes(measure))
  const ticked = readAs((measure) => isCompared(score, measure))
  return (
    <button
      type="button"
      className="close-up"
      aria-label="Show the whole page"
      onPointerDown={keepFocus}
      onClick={toggleSourceShown}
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
        <span className="notice">This measure was not found on the page.</span>
      )}
    </button>
  )
}

// What is looked at while a score is checked, over the music: an issue, or a
// measure that is compared with its page, what can be done about it, and the line
// of the scan it was read from. A button here works while viewing too, and turns
// editing on.
export function ScanStrip(props: {
  run: Run
  onFix: (fix: (editor: Editor) => Editor) => void
  onClose: () => void
}) {
  const { run, onFix, onClose } = props
  const source = useSource()
  const score = useEditor((editor) => editor.score)
  const first = useEditor((editor) => selectedSpan(editor).first)
  const last = useEditor((editor) => selectedSpan(editor).last)
  const isComparing = useEditor((editor) => editor.comparing === 'on')
  const issue = useEditor(currentIssue)
  const issues = issuesOf(score)
  const from = isComparing ? first : (issue?.first ?? first)
  const to = isComparing ? last : (issue?.last ?? last)
  const measures = [...score.measures.keys()].slice(from, to + 1)
  const isTicked = measures.every((measure) => isCompared(score, measure))
  const name = nameOf(measureNumbers(score.measures), measures)
  const place = issue && issues.indexOf(issue) + 1
  // While a measure is mended the keys of these do other things, so the mode
  // that they are offered in is gone to first.
  const fromViewing = (command: Command) => {
    run(commandById('view'))
    run(command)
  }
  const ticking = isTicked ? 'takeTickOff' : 'sameAsPage'
  const right = commandById(isComparing ? ticking : 'passIssue')
  const next = commandById(isComparing ? 'compareAfter' : 'nextIssue')
  return (
    <section
      className="scan-strip"
      aria-label={isComparing ? 'Compare with the page' : 'Issues'}
      data-help={isComparing ? 'comparing' : 'issues'}
    >
      <p className="says" aria-live="polite">
        {isComparing && <strong>{name}</strong>}
        {issue && (
          <span className={tagClass(issue.kind)}>{TAGS[issue.kind]}</span>
        )}
        {(issue || !isComparing) && (
          <span>{issue?.says ?? howMany(issues.length)}</span>
        )}
        <span className="detail">
          {isComparing && comparedInWords(score)}
          {!isComparing && place && `${place} of ${issues.length}`}
        </span>
      </p>
      <div className="does">
        {issue &&
          fixesFor(issue, score).map(({ label, does }) => (
            <button
              key={label}
              type="button"
              onPointerDown={keepFocus}
              onClick={() => onFix(does)}
            >
              {label}
            </button>
          ))}
        {(issue || isComparing) && (
          <button
            type="button"
            aria-pressed={isComparing ? isTicked : undefined}
            aria-description={hint(right)}
            onPointerDown={keepFocus}
            onClick={() =>
              isComparing ? fromViewing(right) : onFix(passIssue)
            }
          >
            It’s right
          </button>
        )}
        {(isComparing || issues.length > 0) && (
          <button
            type="button"
            aria-description={hint(next)}
            onPointerDown={keepFocus}
            onClick={() => (isComparing ? fromViewing(next) : run(next))}
          >
            Next
          </button>
        )}
        {source?.shown && (
          <button
            type="button"
            aria-pressed
            onPointerDown={keepFocus}
            onClick={toggleSourceShown}
          >
            Whole page
          </button>
        )}
        <button type="button" onPointerDown={keepFocus} onClick={onClose}>
          Close
        </button>
      </div>
      {source && !source.shown && (
        <LineOfScan source={source} measures={measures} />
      )}
    </section>
  )
}
