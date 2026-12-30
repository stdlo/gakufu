import { partAt } from '@gakufu/core'
import { useState } from 'react'
import {
  Asked,
  closingFirst,
  CommandGroup,
  commandsAt,
} from './CommandMenu.tsx'
import type { Command } from './command.ts'
import { partAtSelection } from './editor.ts'
import { commandById, isOffered, whereOf } from './lookup.ts'
import { IssuesLine } from './Issues.tsx'
import { Offer } from './Offer.tsx'
import { OpenKeptMark } from './OpenKeptMark.tsx'
import { Opener, Popover } from './Popover.tsx'
import {
  DUPLICATE,
  instrumentActions,
  PART_AS_SCORE,
  UNCHANGING_ACTIONS,
  type ScoreAction,
} from './scoreActions.ts'
import { setCountIn, setSpeed, useSpeed } from './playback.ts'
import { usePointer } from './pointer.ts'
import { prepareToShare } from './sharing.ts'
import { useSource } from './source.ts'
import { Sounds } from './Sounds.tsx'
import { getEditor, update, useEditor } from './store.ts'
import { hint, Tool, type Run } from './Tool.tsx'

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

// The commands of the menu that it draws in a way of their own.
function hasOwnControl({ id, isLong, oneOf }: Command): boolean {
  return (
    oneOf !== undefined ||
    isLong === true ||
    id === 'importSound' ||
    id === 'issues' ||
    id === 'startingTempo' ||
    id === 'piano' ||
    id === 'options' ||
    ROWS.some((row) => row.id === id) ||
    [DUPLICATE, PART_AS_SCORE, ...UNCHANGING_ACTIONS].some(
      ({ command }) => command === id,
    )
  )
}

// The rest: what names the score, how it is laid out, what is done with the
// pages it was read from, and the choices a recorder has.
const COMMANDS_HERE = commandsAt('score')
const NAMING = COMMANDS_HERE.filter(
  (command) => command.ask && !hasOwnControl(command),
)
const LINES = COMMANDS_HERE.filter(({ oneOf }) => oneOf === 'Line breaks')
const STAVES = COMMANDS_HERE.filter(({ oneOf }) => oneOf === 'Piano staves')
const TEXTS = COMMANDS_HERE.filter(({ isLong }) => isLong)
const PAGES = COMMANDS_HERE.filter(
  (command) => !command.ask && !hasOwnControl(command),
)
const RECORDER = COMMANDS_HERE.filter(({ oneOf }) =>
  oneOf?.startsWith('Recorder'),
)

// How fast the score is played, against its own tempo.
function Speed() {
  const speed = useSpeed()
  const percent = `${Math.round(speed * 100)}%`
  return (
    <label className="field speed">
      <span>
        Speed <span className="value">{percent}</span>
      </span>
      <input
        type="range"
        aria-label="Speed"
        min="0.4"
        max="1.5"
        step="0.05"
        value={speed}
        aria-valuetext={percent}
        onChange={(event) => setSpeed(Number(event.target.value))}
      />
    </label>
  )
}

// Everything about the open score and nothing about the app: which score
// it is, its issues, sharing, saving, exporting, and duplicating it, how it is
// played, its title and composer, and for the part the selection is in its
// instrument, what is shown under its staves, its layout on the page, and the
// sound it is played in. The kinds of file, the layout, and the sounds are
// folded, and what only some scores have, a recorder's choices, a piano's
// staves, and the original pages, is there for those alone. A field or a list
// that sets something closes the menu, as in every menu of commands, and one
// that is refused leaves it open.
// What another choice did, or why it did nothing, is said under the heading,
// since the status line may be under the popover, with the button the status
// line offers beside it. The way to the app's options is at its foot, and for
// a finger, whose bar has only what a score is read with, the ways to Help and
// to every command.
export function ThisScore(props: {
  run: Run
  // Whether the score is from a link and not in the library.
  isLinked: boolean
  // Whether the piano keys are shown under it.
  piano: boolean
  // Whether the list of issues is shown.
  issues: boolean
}) {
  const { run } = props
  const score = useEditor((editor) => editor.score)
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  const notice = useEditor((editor) => editor.notice)
  const [isOpen, setOpen] = useState(false)
  const isByTouch = usePointer() === 'touch'
  // Each score opens with no count-in, as it does at its own tempo.
  const [countsIn, setCountsIn] = useState(false)
  const closing: Run = (command, answer) => {
    const isDone = isOffered(command, whereOf(getEditor()))
    const running = isDone ? closingFirst('this-score', run) : run
    running(command, answer)
  }
  const measures = score.measures.length
  const hasPages = useSource() !== undefined
  const isRecorder = part.instrument === 'recorder'
  const isPiano = part.instrument === 'piano'
  const tools = (actions: ScoreAction[]) => (
    <div className="actions">
      {actions.map(({ label, command, format }) => (
        <Tool
          key={label}
          id={command}
          run={run}
          label={label}
          text={format ?? label}
        />
      ))}
    </div>
  )
  // Of a score that is not kept, only what works while viewing.
  const group = (commands: Command[]) => {
    const here = commands.filter(
      (command) => !props.isLinked || command.in === 'any',
    )
    return here.length > 0 && <CommandGroup commands={here} onRun={closing} />
  }
  return (
    <Popover
      id="this-score"
      title="This score"
      refusal={
        isOpen &&
        notice && (
          <div className="refusal">
            <p className="notice" role="status">
              {notice}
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
    >
      <p className="detail">
        <span className="typed">
          {[score.title, score.composer].filter(Boolean).join(' · ')}
        </span>
        {` · ${measures} ${measures === 1 ? 'measure' : 'measures'}`}
        <OpenKeptMark id={score.id} />
      </p>
      <IssuesLine run={closing} pressed={props.issues} />
      {tools([
        ...UNCHANGING_ACTIONS.filter(({ format }) => !format),
        ...(props.isLinked ? [] : [DUPLICATE]),
      ])}
      <details>
        <summary>Export</summary>
        {tools(UNCHANGING_ACTIONS.filter(({ format }) => format))}
      </details>
      <div className="playing">
        <Speed />
        {!props.isLinked && (
          <Asked command={commandById('startingTempo')} onRun={run} />
        )}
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
      {group(NAMING)}
      {!props.isLinked &&
        tools([...instrumentActions(part.instrument), PART_AS_SCORE])}
      {isRecorder && group(RECORDER)}
      <fieldset>
        <legend>Shown under it</legend>
        <div className="checks">
          {ROWS.map(({ id, label, key }) => (
            <label key={id} className="check">
              <input
                type="checkbox"
                checked={part[key] === true}
                onChange={() => run(commandById(id))}
              />
              <span>{label}</span>
            </label>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={props.piano}
              onChange={() => run(commandById('piano'))}
            />
            <span>Piano keys</span>
          </label>
        </div>
      </fieldset>
      <div className="folds">
        <details>
          <summary>Layout</summary>
          {group([...LINES, ...(isPiano ? STAVES : []), ...TEXTS])}
        </details>
        <Sounds run={run} />
      </div>
      {hasPages && group(PAGES)}
      <div className="actions">
        <Opener
          popover="options"
          className="tool"
          title={hint(commandById('options'))}
        >
          Options
        </Opener>
        {isByTouch && (
          <>
            <Opener
              popover="help"
              className="tool"
              title={hint(commandById('help'))}
            >
              Help
            </Opener>
            <Tool id="palette" run={closing} text="Commands" />
          </>
        )}
      </div>
    </Popover>
  )
}
