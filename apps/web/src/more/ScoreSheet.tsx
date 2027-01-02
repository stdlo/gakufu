import { partAt, printedLines } from '@gakufu/core'
import { useId, useState } from 'react'
import { CommandField } from '../CommandField.tsx'
import { closingFirst, commandsAt } from '../CommandMenu.tsx'
import { Transpose } from '../chords/Transpose.tsx'
import type { Command } from '../command.ts'
import { partAtSelection, VIEW_ONLY } from '../editor.ts'
import { INSTRUMENT_NAMES } from '../instrument.ts'
import { commandById, isOffered, whereOf } from '../lookup.ts'
import { nameOfKey } from '../musicKeys.ts'
import type { KeptReport } from '../db.ts'
import { ImportedItems } from '../ImportedItems.tsx'
import { CompareRow, IssuesRow } from '../Issues.tsx'
import { Offer } from '../Offer.tsx'
import { OpenKeptMark } from '../OpenKeptMark.tsx'
import { Pictures } from '../PictureMenu.tsx'
import { pieceItems } from '../pieceItems.ts'
import { isCountedIn, setCountIn, setSpeed, useSpeed } from '../playback.ts'
import {
  MADE_OF_SCORE,
  SCORE_COPIES,
  type ScoreAction,
} from '../scoreActions.ts'
import { TRANSPOSE_SCORE } from '../scoreCommands.ts'
import { Switch } from '../Setting.tsx'
import { usePointer } from '../pointer.ts'
import { prepareToShare } from '../sharing.ts'
import { Sounds } from '../Sounds.tsx'
import { useSource } from '../source.ts'
import { windowFor } from '../ScoreBar.tsx'
import { Speed } from '../Speed.tsx'
import { getEditor, update, useEditor } from '../store.ts'
import { CommandRow, hint, Tool, type Run } from '../Tool.tsx'
import { TOOLS_PAGE, ToolsRow } from '../ToolsButton.tsx'
import { AppRow, MoreAbout } from './AppSheet.tsx'
import { Items, Onward, pagesOf } from './rows.tsx'
import { MORE } from './Sheet.tsx'

// What can be shown under the staves of a part, each with its command.
const ROWS = [
  { id: 'tablature', word: 'Guitar tab', key: 'showTab' },
  { id: 'fingerings', word: 'Recorder', key: 'showFingerings' },
  { id: 'noteNames', word: 'Note names', key: 'showNoteNames' },
] as const

// The pages of the sheet, each by the name of the row that goes there.
const NAMED = 'Name, composer, and tempo'
export const SOUND_PAGE = 'Instrument and sound'
const LAYOUT = 'Lines and layout'
const REPORT = 'Import report'

const COMMANDS_HERE = commandsAt('score')
const answersOf = (name: string) =>
  COMMANDS_HERE.filter(({ oneOf }) => oneOf === name)
const INSTRUMENTS = answersOf('Instrument')
const SIZES = answersOf('Recorder')
const FINGERINGS = answersOf('Recorder fingering')
const STAVES = answersOf('Piano staves')
const LINES = answersOf('Line breaks')
const NAMES = [
  commandById('title'),
  commandById('composer'),
  commandById('startingTempo'),
]
const TEXTS = COMMANDS_HERE.filter(({ isLong }) => isLong)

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

// The key the score starts in, between what moves all of it a semitone down and up.
function Key({ run }: { run: Run }) {
  const key = useEditor(({ score }) => score.measures[0]?.key)
  return (
    <Transpose
      named={key && nameOfKey(key)}
      onChange={(semitones) => run(TRANSPOSE_SCORE, String(semitones))}
    />
  )
}

// What is shown under the staves of the part the selection is in, each on or off.
function Shown({ run }: { run: Run }) {
  const id = useId()
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  return (
    <div className="setting choice">
      <span id={id}>Show</span>
      <div className="segmented" role="group" aria-labelledby={id}>
        {ROWS.map((row) => (
          <button
            key={row.id}
            type="button"
            aria-pressed={part[row.key] === true}
            aria-description={commandById(row.id).title}
            onClick={() => run(commandById(row.id))}
          >
            {row.word}
          </button>
        ))}
      </div>
    </div>
  )
}

function Names({ run }: { run: Run }) {
  return (
    <div className="settings">
      {NAMES.map((command) => (
        <CommandField key={command.title} command={command} run={run} />
      ))}
    </div>
  )
}

// The instrument of the part the selection is in, and how the score sounds. A
// choice leaves the page open, so that the next can be made.
function InstrumentAndSound(props: { run: Run; isLinked: boolean }) {
  const { run, isLinked } = props
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const [countsIn, setCountsIn] = useState(isCountedIn)
  return (
    <>
      <div className="settings">
        {!isLinked && (
          <CommandChoice name="Instrument" answers={INSTRUMENTS} run={run} />
        )}
        {instrument === 'recorder' && (
          <>
            {!isLinked && (
              <CommandChoice name="Recorder" answers={SIZES} run={run} />
            )}
            <CommandChoice name="Fingering" answers={FINGERINGS} run={run} />
          </>
        )}
        <Switch
          name="Count-in"
          isOn={countsIn}
          onTurn={(isOn) => {
            setCountsIn(isOn)
            setCountIn(isOn)
          }}
        />
      </div>
      <Sounds run={run} />
    </>
  )
}

function LinesAndLayout(props: { run: Run; isLinked: boolean }) {
  const { run, isLinked } = props
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const pages = useSource()
  return (
    <div className="settings">
      <LineBreaks run={run} />
      {!isLinked && (
        <>
          {instrument === 'piano' && (
            <CommandChoice name="Piano staves" answers={STAVES} run={run} />
          )}
          {TEXTS.map((command) => (
            <CommandField key={command.title} command={command} run={run} />
          ))}
          {pages && (
            <Tool id="removePages" run={run} text="Remove original pages" />
          )}
        </>
      )}
    </div>
  )
}

// What an import left out or changed, which is only to know.
function ImportReport({ report }: { report: KeptReport }) {
  return (
    <div className="imported">
      <ImportedItems items={report.items} numbers={report.numbers} />
    </div>
  )
}

// The sheet about the open score: what is done with it, and what is set for it. A
// choice of what is set leaves it open. What a press did, or why it did nothing,
// is said under its heading, since the status line may be under the sheet, with
// the button the status line offers beside it.
export function ScoreSheet(props: {
  run: Run
  // Whether the score is from a link and not in the library.
  isLinked: boolean
  // What came of its import, for one that was imported.
  report: KeptReport | undefined
}) {
  const { run, isLinked, report } = props
  const id = useEditor((editor) => editor.score.id)
  const title = useEditor((editor) => editor.score.title)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const notice = useEditor((editor) => editor.notice)
  const speed = useSpeed()
  const isByTouch = usePointer() === 'touch'
  const source = useSource()
  // The note to tap is under the sheet, which has the button itself.
  const said =
    notice === VIEW_ONLY.touch ? 'Viewing. “Change” starts editing.' : notice
  const [isOpen, setOpen] = useState(false)
  // What is done over the score closes the sheet, unless the mode has none of it.
  const leaving: Run = (command, answer) => {
    const isDone = isOffered(command, whereOf(getEditor()))
    const running = isDone ? closingFirst(MORE, run) : run
    running(command, answer)
  }
  const doing = (command: string) => () => leaving(commandById(command))
  const itemOf = ({ label, picture, command }: ScoreAction) => ({
    label,
    picture,
    run: doing(command),
  })
  const items = pieceItems({
    share: doing('shareLink'),
    copies: SCORE_COPIES.map(itemOf),
    turns: isLinked ? [] : MADE_OF_SCORE.map(itemOf),
    duplicate: isLinked ? undefined : doing('duplicate'),
  })
  return (
    <MoreAbout
      title={title}
      beside={<OpenKeptMark id={id} />}
      pages={[
        ...pagesOf(items),
        { name: NAMED, holds: <Names run={run} /> },
        {
          name: SOUND_PAGE,
          holds: <InstrumentAndSound run={run} isLinked={isLinked} />,
        },
        {
          name: LAYOUT,
          holds: <LinesAndLayout run={run} isLinked={isLinked} />,
        },
        ...(report
          ? [{ name: REPORT, holds: <ImportReport report={report} /> }]
          : []),
        TOOLS_PAGE,
      ]}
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
    >
      <Pictures run={run}>
        <Items items={items} />
        <div className="settings">
          {!isLinked && <Key run={run} />}
          <Speed speed={speed} onChange={setSpeed} />
          <Shown run={run} />
          {/* The bar at the foot has the instrument's own. */}
          {isByTouch && (
            <CommandRow
              command={commandById(
                windowFor(instrument).id === 'piano' ? 'panel' : 'piano',
              )}
              run={leaving}
            />
          )}
          {!isLinked && <Onward page={NAMED} />}
          <Onward page={SOUND_PAGE} detail={INSTRUMENT_NAMES[instrument]} />
          <Onward page={LAYOUT} />
          <IssuesRow run={leaving} />
          <CompareRow run={leaving} />
          {source && (
            <CommandRow
              command={commandById('originalPages')}
              run={leaving}
              detail={source.shown ? 'Shown' : 'Hidden'}
            />
          )}
          {report && <Onward page={REPORT} />}
          <ToolsRow />
          <AppRow />
        </div>
      </Pictures>
    </MoreAbout>
  )
}
