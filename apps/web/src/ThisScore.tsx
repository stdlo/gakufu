import { useState } from 'react'
import { Icon } from './icons.tsx'
import { partAtSelection } from './editor.ts'
import { commandById } from './lookup.ts'
import { Opener, Popover } from './Popover.tsx'
import { scoreActions, UNCHANGING_ACTIONS } from './scoreActions.ts'
import { prepareToShare } from './sharing.ts'
import { Sounds } from './Sounds.tsx'
import { update, useEditor } from './store.ts'
import { hint, Tool, type Run } from './Tool.tsx'

// What can be shown under the staves of a part, each with its command.
const ROWS = [
  {
    id: 'tablature',
    label: 'Guitar tablature under the staff',
    key: 'showTab',
  },
  {
    id: 'fingerings',
    label: 'Recorder fingerings under the notes',
    key: 'showFingerings',
  },
  {
    id: 'noteNames',
    label: 'Note names under the notes',
    key: 'showNoteNames',
  },
] as const

// Everything about the open score and nothing about the app: which score
// it is, sharing, saving, and exporting it, changing its instrument, and
// for the part the selection is in what is shown under its staves and the
// sound it is played in. What a choice did, or why it did nothing, is said
// under the heading, since the status line may be under the popover. On a phone, whose top bar has no room for
// it, the way to the app's own options is at its foot, set apart.
export function ThisScore(props: {
  run: Run
  // Whether the score is from a link and not in the library.
  isLinked: boolean
}) {
  const { run } = props
  const score = useEditor((editor) => editor.score)
  const part = useEditor(
    (editor) => editor.score.parts[partAtSelection(editor)],
  )
  const notice = useEditor((editor) => editor.notice)
  const [isOpen, setOpen] = useState(false)
  const measures = score.measures.length
  const actions = props.isLinked ? UNCHANGING_ACTIONS : scoreActions(score)
  const tools = (wanted: boolean) =>
    actions
      .filter((action) => (action.does === 'changeTo') === wanted)
      .map((action) => (
        <Tool
          key={action.label}
          id={action.command}
          run={run}
          text={action.label}
        />
      ))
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
      </p>
      <fieldset>
        <legend>Share, save, or export</legend>
        <div className="actions">{tools(false)}</div>
      </fieldset>
      {tools(true).length > 0 && (
        <fieldset>
          <legend>Instrument</legend>
          <div className="actions">{tools(true)}</div>
        </fieldset>
      )}
      <fieldset>
        <legend>Under the staves</legend>
        {ROWS.map(({ id, label, key }) => (
          <label key={id} className="check">
            <input
              type="checkbox"
              checked={part?.[key] === true}
              onChange={() => run(commandById(id))}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <Sounds />
      <fieldset className="of-the-app">
        <legend>Gakufu, for every score</legend>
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
