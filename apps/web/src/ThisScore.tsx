import { partAt } from '@gakufu/core'
import { useState } from 'react'
import { closingFirst, CommandGroup, commandsAt } from './CommandMenu.tsx'
import { Icon } from './icons.tsx'
import type { Command } from './command.ts'
import { partAtSelection } from './editor.ts'
import { HelpAt } from './HelpAt.tsx'
import { commandById } from './lookup.ts'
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
import { setCountIn } from './playback.ts'
import { prepareToShare } from './sharing.ts'
import { isOfSound } from './soundNotices.ts'
import { Sounds } from './Sounds.tsx'
import { update, useEditor } from './store.ts'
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
function hasOwnControl({ id, oneOf }: Command): boolean {
  return (
    oneOf === 'Instrument' ||
    oneOf === 'Sound of this part' ||
    id === 'importSound' ||
    id === 'repeat' ||
    ROWS.some((row) => row.id === id) ||
    [DUPLICATE, PART_AS_SCORE, ...UNCHANGING_ACTIONS].some(
      ({ command }) => command === id,
    )
  )
}

// The rest of them, each group of a kind with its name, but for the
// recorder's, whose fields say it.
const OTHERS = commandsAt('score').filter((command) => !hasOwnControl(command))
const GROUPS: [string | undefined, Command[]][] = [
  ['Title and composer', OTHERS.filter(({ ask }) => ask)],
  [undefined, OTHERS.filter(({ oneOf }) => oneOf)],
  ['To check', OTHERS.filter(({ ask, oneOf }) => !ask && !oneOf)],
]

// Everything about the open score and nothing about the app: which score
// it is, repeating a passage of it, sharing, saving, and exporting it, its
// title and composer, what is left to check in it, and for the part the
// selection is in its instrument, what is shown under its staves, and the
// sound it is played in. A field or a list that sets something closes the
// menu, as in every menu of commands, and so does Repeat, whose passage is on
// the page. What another choice did, or why it did nothing, is said under the
// heading, since the status line may be under the popover, with the button
// the status line offers beside it. On a phone, whose top bar has no room for
// it, the way to the app's own options is at its foot, set apart.
export function ThisScore(props: {
  run: Run
  // Whether the score is from a link and not in the library.
  isLinked: boolean
}) {
  const { run } = props
  const score = useEditor((editor) => editor.score)
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  const notice = useEditor((editor) => editor.notice)
  const [isOpen, setOpen] = useState(false)
  // Each score opens with no count-in, as it does at its own tempo.
  const [countsIn, setCountsIn] = useState(false)
  const measures = score.measures.length
  const tools = (actions: ScoreAction[]) => (
    <div className="actions">
      {actions.map(({ label, command }) => (
        <Tool key={label} id={command} run={run} text={label} />
      ))}
    </div>
  )
  // Of a score that is not kept, only what works while viewing.
  const groups = GROUPS.map(([legend, commands]) => ({
    legend,
    commands: commands.filter(
      (command) => !props.isLinked || command.in === 'any',
    ),
  })).filter(({ commands }) => commands.length > 0)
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
            {isOfSound(notice) && <HelpAt topic="silence" />}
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
      <fieldset className="kind">
        <legend>Playing</legend>
        <div className="choices">
          <Tool
            id="repeat"
            run={closingFirst('this-score', run)}
            text="Repeat"
          />
        </div>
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
      </fieldset>
      <fieldset>
        <legend>Share, save, or export</legend>
        {tools([...UNCHANGING_ACTIONS, ...(props.isLinked ? [] : [DUPLICATE])])}
      </fieldset>
      {!props.isLinked && (
        <fieldset>
          <legend>Instrument</legend>
          {tools([...instrumentActions(part.instrument), PART_AS_SCORE])}
        </fieldset>
      )}
      {groups.map((group) => (
        <CommandGroup
          key={group.commands[0]?.title}
          {...group}
          onRun={closingFirst('this-score', run)}
        />
      ))}
      <fieldset>
        <legend>Under the staves</legend>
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
      </fieldset>
      <Sounds run={run} />
      <fieldset className="of-the-app">
        <legend>For every score</legend>
        <Opener
          popover="options"
          className="aside"
          title={hint(commandById('options'))}
        >
          <Icon name="sliders" />
          Options
        </Opener>
      </fieldset>
    </Popover>
  )
}
