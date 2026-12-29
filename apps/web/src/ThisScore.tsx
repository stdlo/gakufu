import { useState } from 'react'
import { Icon } from './icons.tsx'
import { partAtSelection } from './editor.ts'
import { commandById } from './lookup.ts'
import { Opener, Popover } from './Popover.tsx'
import { scoreActions, type ScoreAction } from './scoreActions.ts'
import { update, useEditor } from './store.ts'
import { hint, Tool, type Run } from './Tool.tsx'

// The command that does each thing to the open score, which the command
// list has too.
function commandOf(action: ScoreAction): string {
  switch (action.does) {
    case 'saveCopy':
    case 'exportMusicXml':
    case 'exportMidi':
      return action.does
    case 'exportPdf':
      return 'print'
    case 'changeTo':
      return `instrument-${action.instrument}`
  }
}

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
// it is, saving and exporting it, changing its instrument, and what is
// shown under the staves of the part the selection is in. What a choice
// did, or why it did nothing, is said under the heading, since the status
// line may be under the popover. The way to the app's own options is at
// its foot, set apart.
export function ThisScore(props: { run: Run }) {
  const { run } = props
  const score = useEditor((editor) => editor.score)
  const part = useEditor(
    (editor) => editor.score.parts[partAtSelection(editor)],
  )
  const notice = useEditor((editor) => editor.notice)
  const [isOpen, setOpen] = useState(false)
  const measures = score.measures.length
  const actions = scoreActions(score)
  const tools = (wanted: boolean) =>
    actions
      .filter((action) => (action.does === 'changeTo') === wanted)
      .map((action) => (
        <Tool
          key={action.label}
          id={commandOf(action)}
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
        update((editor) => editor)
        setOpen(true)
      }}
      onClose={() => setOpen(false)}
    >
      <p className="detail">
        {[
          score.title,
          score.composer,
          `${measures} ${measures === 1 ? 'measure' : 'measures'}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <fieldset>
        <legend>Save or export</legend>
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
