import { measureNumbers } from '@gakufu/core'
import { Fragment, useMemo } from 'react'
import { holdsSelecting, MODE_WORD, pickedNote, type Editor } from './editor.ts'
import { fingersDetail } from './fingers.ts'
import { HelpOpener } from './Help.tsx'
import { hintsIn } from './keys.ts'
import { commandById, whereOf } from './lookup.ts'
import { lengthNotice, measuresDetail } from './measures.ts'
import { isStacking } from './modes.ts'
import { selectingInWords } from './selecting.ts'
import { useEditor } from './store.ts'
import { CommandTool, type Run } from './Tool.tsx'

// What a mode's word on the status line is followed by: what of the mode
// can differ while it is on.
function modeDetail(editor: Editor): string | undefined {
  const { mode } = editor
  if (isStacking(editor)) return 'stack'
  if (pickedNote(editor)) return 'one note of the chord'
  if (mode.name === 'lyrics') return `verse ${mode.verse}`
  if (mode.name === 'fingers') return fingersDetail(editor)
  if (mode.name === 'measures') return measuresDetail(editor)
  return undefined
}

// The line at the bottom: the mode, what its keys do, where the selection
// is, and anything that needs saying. The mode's word stands in a block of
// the mode's colour and is no key hint, so hiding the hints leaves it.
export function StatusLine(props: { hints: boolean; run: Run }) {
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  // Read from the whole table of commands, so only when it can differ.
  const hasSeveralWords = useEditor(
    (editor) => whereOf(editor).hasSeveralWords ?? false,
  )
  const hints = useMemo(
    () =>
      props.hints ? hintsIn({ mode, instrument, hasSeveralWords }) : undefined,
    [props.hints, mode, instrument, hasSeveralWords],
  )
  const detail = useEditor(modeDetail)
  const notice = useEditor((editor) => editor.notice)
  // Its strings are read one by one, since a new set is made at every
  // reading. A finger is told what a tap does, and a keyboard its keys.
  const by = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  const selecting = (editor: Editor) => selectingInWords(editor, by)
  const count = useEditor((editor) => selecting(editor)?.count)
  const does = useEditor((editor) => selecting(editor)?.does)
  const ends = useEditor((editor) => selecting(editor)?.ends)
  const held = useEditor(holdsSelecting)
  // The command that would have worked, as a button beside what was said.
  // It is named by all the command does, so that no two buttons on the
  // screen have one name.
  const offer = useEditor((editor) => editor.offer)
  const offered = notice && offer ? commandById(offer) : undefined
  // Measures says its measures beside its word.
  const measure = useEditor(({ mode, cursor, selection }) => {
    if (mode.name === 'measures') return undefined
    return mode.name === 'notes' ? cursor.measure : selection?.head.measure
  })
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  const uneven = useEditor(lengthNotice)
  return (
    <footer className="status">
      {count ? (
        <strong className="mode selecting">Select</strong>
      ) : (
        <strong className="mode">{MODE_WORD[mode]}</strong>
      )}
      {(count ?? detail) && (
        <span className="mode-detail">{count ?? detail}</span>
      )}
      {hints && !does && (
        <span className="hints">
          {hints.map(({ keys, does }, index) => (
            <Fragment key={does}>
              {index > 0 && ' · '}
              <kbd>{keys}</kbd> {does}
            </Fragment>
          ))}
        </span>
      )}
      <span className="gap" />
      {notice && (
        <span className="notice" role="status">
          {notice}
        </span>
      )}
      {/* A drag changes it at every note, so it is no announcement. */}
      {!notice && does && (
        <span className={held ? 'run held' : 'run'}>
          <span className="does">{does} </span>
          {ends}
        </span>
      )}
      {offered && (
        <span className="offer">
          <CommandTool
            command={offered}
            run={props.run}
            text={offered.name ?? offered.title}
            label={offered.title}
          />
        </span>
      )}
      {uneven && <span className="place problem">{uneven}</span>}
      {!uneven && measure !== undefined && (
        <span className="place">
          {numbers[measure] === 0
            ? 'Pickup measure'
            : `Measure ${numbers[measure]} of ${numbers.at(-1)}`}
        </span>
      )}
      <HelpOpener />
    </footer>
  )
}
