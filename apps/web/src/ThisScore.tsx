import { partAt, printedLines } from '@gakufu/core'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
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
  EXPORTS,
  MAKE_SONG,
  PART_AS_SCORE,
  SHARE_LINK,
} from './scoreActions.ts'
import { setCountIn, setSpeed, useSpeed } from './playback.ts'
import { usePointer } from './pointer.ts'
import { Switch } from './Setting.tsx'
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

// What a button whose name ends with an ellipsis holds, as the line of the same
// name does in the score's menu in the library. The instrument is changed in
// its own row, under them.
const HELD = {
  'Export…': EXPORTS,
  'Turn into…': [PART_AS_SCORE, MAKE_SONG],
}
type Held = keyof typeof HELD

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
    <div className="setting choice">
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
    <label className="setting">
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
function ScoreSettings(props: {
  // Which score it is.
  id: string
  run: Run
  isLinked: boolean
  // What is done with the score, which stands between what is shown and what
  // the score is.
  doneWith: ReactNode
}) {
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
      <fieldset className="settings">
        <legend>Playing</legend>
        <Speed speed={speed} onChange={setSpeed} />
        {!isLinked && <CommandField command={TEMPO} run={run} />}
        <Switch
          name="Count-in"
          isOn={countsIn}
          onTurn={(isOn) => {
            setCountsIn(isOn)
            setCountIn(isOn)
          }}
        />
      </fieldset>
      <fieldset className="settings">
        <legend>Shown</legend>
        {shown.map(({ id, label, isShown }) => (
          <Switch
            key={id}
            name={label}
            isOn={isShown}
            onTurn={() => run(commandById(id))}
          />
        ))}
      </fieldset>
      {props.doneWith}
      <fieldset className="settings">
        <legend>
          This score
          <OpenKeptMark id={props.id} />
        </legend>
        {!isLinked && (
          <>
            <CommandField command={TITLE} run={run} />
            <CommandField command={COMPOSER} run={run} />
            <CommandChoice name="Instrument" answers={INSTRUMENTS} run={run} />
          </>
        )}
        {isRecorder && !isLinked && (
          <CommandChoice name="Recorder" answers={SIZES} run={run} />
        )}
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
      </fieldset>
    </>
  )
}

// What is done with the score, each a plain button in one press, in two lines.
// One whose name ends with an ellipsis holds more, which stands in the buttons'
// place with Back last, so that nothing under them moves. The keyboard goes in
// with it and comes back out to its button.
function DoneWith(props: {
  run: Run
  leaving: Run
  isLinked: boolean
  issues: boolean
  held: Held | undefined
  onHold: (held: Held | undefined) => void
}) {
  const { run, isLinked, held, onHold } = props
  const isByTouch = usePointer() === 'touch'
  const box = useRef<HTMLDivElement>(null)
  const left = useRef<Held>(undefined)
  useEffect(() => {
    const from = held ? '[data-holds]:not([data-off])' : '[data-opens]'
    const buttons = [
      ...(box.current?.querySelectorAll<HTMLElement>(`${from} button`) ?? []),
    ]
    const back = buttons.find((button) => button.textContent === left.current)
    if (held) buttons[0]?.focus()
    else back?.focus()
    left.current = held
  }, [held])
  const opens = (name: Held) => (
    <button className="tool" onClick={() => onHold(name)}>
      {name}
    </button>
  )
  return (
    <div className="done-with" ref={box}>
      <div className="actions" data-opens data-off={held ? '' : undefined}>
        {/* A finger has it in “+”, beside what is selected. */}
        {!isLinked && !isByTouch && <TransposeOpener />}
        <Tool id={SHARE_LINK.command} run={run} text={SHARE_LINK.label} />
        {opens('Export…')}
        {!isLinked && (
          <>
            <Tool id={DUPLICATE.command} run={run} text={DUPLICATE.label} />
            {opens('Turn into…')}
          </>
        )}
        <IssuesTool run={props.leaving} pressed={props.issues} />
        <CompareTool run={props.leaving} />
      </div>
      {Object.entries(HELD).map(([name, actions]) => (
        <div
          key={name}
          className="actions"
          data-holds
          data-off={name === held ? undefined : ''}
        >
          {actions.map(({ label, command, format = label }) => (
            <Tool
              key={label}
              id={command}
              run={run}
              label={label}
              text={format}
            />
          ))}
          <button className="tool" onClick={() => onHold(undefined)}>
            Back
          </button>
        </div>
      ))}
    </div>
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
  const id = useEditor((editor) => editor.score.id)
  const notice = useEditor((editor) => editor.notice)
  // The note to tap is under the panel, which has the button itself.
  const said =
    notice === VIEW_ONLY.touch ? 'Viewing. “Change” starts editing.' : notice
  const [isOpen, setOpen] = useState(false)
  const [held, setHeld] = useState<Held>()
  const leaving: Run = (command, answer) => {
    const isDone = isOffered(command, whereOf(getEditor()))
    const running = isDone ? closingFirst(OPTIONS, run) : run
    running(command, answer)
  }
  return (
    <Options
      own={{
        name: 'This score',
        holds: (
          <ScoreSettings
            id={id}
            run={run}
            isLinked={isLinked}
            doneWith={
              <DoneWith
                run={run}
                leaving={leaving}
                isLinked={isLinked}
                issues={props.issues}
                held={held}
                onHold={setHeld}
              />
            }
          />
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
      onClose={() => {
        setOpen(false)
        setHeld(undefined)
      }}
    />
  )
}
