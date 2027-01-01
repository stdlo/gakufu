import { partAt, printedLines } from '@gakufu/core'
import { useId, useState } from 'react'
import { TransposeOpener } from './Transpose.tsx'
import { closingFirst, commandsAt } from './CommandMenu.tsx'
import type { Command } from './command.ts'
import { partAtSelection, VIEW_ONLY } from './editor.ts'
import { commandById, isOffered, whereOf } from './lookup.ts'
import { Fold } from './Fold.tsx'
import { CompareTool } from './CompareBar.tsx'
import { IssuesTool } from './Issues.tsx'
import { Offer } from './Offer.tsx'
import { OpenKeptMark } from './OpenKeptMark.tsx'
import { Options, OPTIONS, WaysByTouch } from './Options.tsx'
import {
  DUPLICATE,
  MAKE_SONG,
  PART_AS_SCORE,
  UNCHANGING_ACTIONS,
} from './scoreActions.ts'
import { setCountIn, setSpeed, useSpeed } from './playback.ts'
import { usePointer } from './pointer.ts'
import { prepareToShare } from './sharing.ts'
import { useSource } from './source.ts'
import { Sounds } from './Sounds.tsx'
import { Speed } from './Speed.tsx'
import { getEditor, update, useEditor } from './store.ts'
import { hint, Tool, type Run } from './Tool.tsx'
import { ToolsButton } from './ToolsButton.tsx'
import { TypedField } from './TypedField.tsx'

// What can be shown under the staves of a part, each with its command.
const ROWS = [
  {
    id: 'tablature',
    label: 'Guitar tablature',
    key: 'showTab',
  },
  {
    id: 'fingerings',
    label: 'Recorder fingerings',
    key: 'showFingerings',
  },
  {
    id: 'noteNames',
    label: 'Note names',
    key: 'showNoteNames',
  },
] as const

const COMMANDS_HERE = commandsAt('score')
const answersOf = (name: string) =>
  COMMANDS_HERE.filter(({ oneOf }) => oneOf === name)
const INSTRUMENTS = answersOf('Instrument')
const SIZES = answersOf('Recorder')
const FINGERINGS = answersOf('Recorder fingering')
const STAVES = answersOf('Piano staves')
const LINES = answersOf('Line breaks')
const TITLE = commandById('title')
const COMPOSER = commandById('composer')
const TEMPO = commandById('startingTempo')
const TEXTS = COMMANDS_HERE.filter(({ isLong }) => isLong)

const GIVING = UNCHANGING_ACTIONS.filter(({ format }) => !format)
const EXPORTING = UNCHANGING_ACTIONS.filter(({ format }) => format)
const MAKING = [DUPLICATE, PART_AS_SCORE, MAKE_SONG]

// What a command sets, as a field.
function CommandField({ command, run }: { command: Command; run: Run }) {
  const { answered, ask, isLong, name, title } = command
  const inForce = useEditor((editor) => answered?.(editor) ?? '')
  const isHere = useEditor((editor) => isOffered(command, whereOf(editor)))
  return (
    <TypedField
      label={name ?? title}
      value={inForce}
      isLong={isLong}
      says={isHere ? ask : hint(command, isHere)}
      onTyped={(typed) => {
        const { score } = getEditor()
        run(command, typed)
        const now = getEditor()
        return now.score !== score || now.notice === undefined
      }}
      refuse={isHere ? undefined : () => run(command)}
    />
  )
}

// What a choice says it is called: its title without the choice's name.
function answerOf({ title }: Command): string {
  const answer = title.slice(title.indexOf(': ') + 2)
  return answer.charAt(0).toUpperCase() + answer.slice(1)
}

// The few answers of one choice side by side, the one in force pressed.
function CommandChoice(props: { name: string; answers: Command[]; run: Run }) {
  const { name, answers, run } = props
  const id = useId()
  const inForce = useEditor((editor) =>
    answers.findIndex((answer) => answer.isInForce?.(editor)),
  )
  const isHere = useEditor((editor) =>
    answers.some((answer) => isOffered(answer, whereOf(editor))),
  )
  return (
    <div className="field beside">
      <span id={id}>{name}</span>
      <div className="segmented" role="group" aria-labelledby={id}>
        {answers.map((answer, index) => (
          <button
            key={answer.title}
            type="button"
            aria-pressed={index === inForce}
            aria-disabled={isHere ? undefined : true}
            aria-description={hint(answer, isHere)}
            onClick={() => index !== inForce && run(answer)}
          >
            {answerOf(answer)}
          </button>
        ))}
      </div>
    </div>
  )
}

// Where the lines break. An answer is taken as it is chosen, since it changes
// how the score is drawn and none of its music. A score that was never printed
// has no lines to break as they were.
function LineBreaks({ run }: { run: Run }) {
  const inForce = useEditor((editor) =>
    LINES.find(({ isInForce }) => isInForce?.(editor)),
  )
  const isPrinted = useEditor(({ score }) => printedLines(score).length > 0)
  return (
    <label className="field">
      <span>Line breaks</span>
      <select
        value={inForce?.id}
        onChange={(event) => run(commandById(event.target.value))}
      >
        {LINES.filter(({ id }) => isPrinted || id !== 'lines-printed').map(
          (answer) => (
            <option key={answer.id} value={answer.id}>
              {answerOf(answer)}
            </option>
          ),
        )}
      </select>
    </label>
  )
}

// What is set for the part the selection is in, and for the whole score. A
// choice leaves the panel open, so that the next can be made.
function ScoreSettings(props: { run: Run; isLinked: boolean }) {
  const { run, isLinked } = props
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  const speed = useSpeed()
  // Each score opens with no count-in, as it does at its own tempo.
  const [countsIn, setCountsIn] = useState(false)
  const pages = useSource()
  const isRecorder = part.instrument === 'recorder'
  const shown = [
    ...ROWS.map(({ id, label, key }) => ({
      id,
      label,
      isShown: part[key] === true,
    })),
    ...(pages
      ? [{ id: 'originalPages', label: 'Original pages', isShown: pages.shown }]
      : []),
  ]
  return (
    <>
      <div className="playing">
        <Speed speed={speed} onChange={setSpeed} />
        {!isLinked && <CommandField command={TEMPO} run={run} />}
        <label className="check">
          <input
            type="checkbox"
            checked={countsIn}
            onChange={(event) => {
              setCountsIn(event.target.checked)
              setCountIn(event.target.checked)
            }}
          />
          <span>Count-in</span>
        </label>
      </div>
      <fieldset>
        <legend>Shown</legend>
        <div className="checks">
          {shown.map(({ id, label, isShown }) => (
            <label key={id} className="check">
              <input
                type="checkbox"
                checked={isShown}
                onChange={() => run(commandById(id))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {!isLinked && (
        <>
          <div className="fields">
            <CommandField command={TITLE} run={run} />
            <CommandField command={COMPOSER} run={run} />
          </div>
          <CommandChoice name="Instrument" answers={INSTRUMENTS} run={run} />
        </>
      )}
      {isRecorder && !isLinked && (
        <CommandChoice name="Recorder" answers={SIZES} run={run} />
      )}
      <div className="folds">
        <Fold name="Layout">
          <LineBreaks run={run} />
          {isRecorder && (
            <CommandChoice name="Fingering" answers={FINGERINGS} run={run} />
          )}
          {!isLinked && (
            <>
              {part.instrument === 'piano' && (
                <CommandChoice name="Piano staves" answers={STAVES} run={run} />
              )}
              {TEXTS.map((command) => (
                <CommandField key={command.title} command={command} run={run} />
              ))}
              {pages && (
                <div className="actions">
                  <Tool
                    id="removePages"
                    run={run}
                    text="Remove original pages"
                  />
                </div>
              )}
            </>
          )}
        </Fold>
        <Sounds run={run} />
      </div>
    </>
  )
}

// What the open score gives Options: which score it is, what is done with it,
// each in one press, and under that what is set for it. What a press did, or
// why it did nothing, is said under the heading, since the status line may be
// under the panel, with the button the status line offers beside it. A finger's
// bar has only what a score is read with, so the panel then has the way to every
// command.
export function ThisScore(props: {
  run: Run
  // Whether the score is from a link and not in the library.
  isLinked: boolean
  // Whether the list of issues is shown.
  issues: boolean
}) {
  const { run, isLinked } = props
  const score = useEditor((editor) => editor.score)
  const notice = useEditor((editor) => editor.notice)
  // The note to tap is under the panel, which has the button itself.
  const said =
    notice === VIEW_ONLY.touch ? 'Viewing. “Change” starts editing.' : notice
  const [isOpen, setOpen] = useState(false)
  const isByTouch = usePointer() === 'touch'
  const leaving: Run = (command, answer) => {
    const isDone = isOffered(command, whereOf(getEditor()))
    const running = isDone ? closingFirst(OPTIONS, run) : run
    running(command, answer)
  }
  const measures = score.measures.length
  return (
    <Options
      own={{
        name: 'This score',
        holds: (
          <>
            <p className="detail">
              <span className="typed">{score.title}</span>
              {` · ${measures} ${measures === 1 ? 'measure' : 'measures'}`}
              <OpenKeptMark id={score.id} />
            </p>
            <div className="done-with">
              <div className="actions">
                {[...GIVING, ...(isLinked ? [] : MAKING)].map(
                  ({ label, command }) => (
                    <Tool key={label} id={command} run={run} text={label} />
                  ),
                )}
                {/* A finger has it in “+”, beside what is selected. */}
                {!isLinked && !isByTouch && <TransposeOpener />}
                <IssuesTool run={leaving} pressed={props.issues} />
                <CompareTool run={leaving} />
              </div>
              <div className="actions exporting">
                <span className="detail">Export</span>
                {EXPORTING.map(({ label, command, format = label }) => (
                  <Tool
                    key={label}
                    id={command}
                    run={run}
                    label={label}
                    text={format}
                  />
                ))}
              </div>
            </div>
            <ScoreSettings run={run} isLinked={isLinked} />
          </>
        ),
      }}
      ways={
        <>
          <WaysByTouch>
            <Tool id="find" run={leaving} text="Find" />
          </WaysByTouch>
          <ToolsButton />
        </>
      }
      refusal={
        isOpen &&
        said && (
          <div className="refusal">
            <p className="notice" role="status">
              {said}
            </p>
            <Offer run={run} />
          </div>
        )
      }
      // What was said before it opened is not about what is done here.
      onOpen={() => {
        prepareToShare()
        update((editor) => editor)
        setOpen(true)
      }}
      onClose={() => setOpen(false)}
    />
  )
}
