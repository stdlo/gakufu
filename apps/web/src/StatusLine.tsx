import { measureNumbers } from '@gakufu/core'
import { useMemo, useRef } from 'react'
import { useDescribed } from './described.ts'
import { currentIssue } from './issueActions.ts'
import { holdsSelecting } from './editor.ts'
import { hintsIn } from './keys.ts'
import { commandById, whereOf, type Where } from './lookup.ts'
import { isTyping } from './modes.ts'
import { Offer } from './Offer.tsx'
import { Opener } from './Popover.tsx'
import { pressedBy, usePointer, type By, type Told } from './pointer.ts'
import { isOfSound } from './soundNotices.ts'
import { statusOf, type Status } from './statusWords.ts'
import { useEditor } from './store.ts'
import { useWholeRow } from './wholeRow.ts'
import { openText } from './verseText.ts'
import { Tool, type Run } from './Tool.tsx'

const PLAYING: Told = {
  keys: 'Playing. Space pauses, Esc stops.',
  touch: 'Playing. “Pause” stops it.',
}

const REPEATING: Told = {
  keys: 'Repeating. Space or Esc stops.',
  touch: 'Repeating. “Pause” stops it.',
}

// The same where the button beside it stops it.
const REPEATS = 'Repeating.'

const NOT_KEPT = 'Not kept. Keep it to edit.'

// One of the status's words, read alone since a new set of them is made at
// every reading.
function useStatus<Key extends keyof Status>(key: Key, by: By): Status[Key] {
  return useEditor((editor) => statusOf(editor, by)[key])
}

// The key hints from the last to the first, which is the most useful.
function lastHints(line: HTMLElement): Element[] {
  return [...line.querySelectorAll('.hint')].toReversed()
}

// What was last said. Help opens at the sounds while a silent score is said.
function Notice({ text }: { text: string }) {
  return (
    <span
      className="notice"
      role="status"
      data-help={isOfSound(text) ? 'sounds' : undefined}
    >
      {text}
    </span>
  )
}

// Whether a passage repeats while a finger has a kit with no Pause, so that
// what ends it stands under the score.
function useNeedsStop(): boolean {
  const isByTouch = usePointer() === 'touch'
  const isWithoutPause = useEditor(
    ({ passage, mode }) =>
      passage !== undefined &&
      mode.name !== 'view' &&
      !commandById('playFrom').kits?.includes(mode.name),
  )
  return isByTouch && isWithoutPause
}

// What a finger is told over the foot of the page, in place of the status line
// until a key says that there is a keyboard, and only while there is something
// to say: a notice, what a tap does once selecting is held on, or
// that a passage repeats where nothing else ends it.
export function Saying(props: { run: Run }) {
  const notice = useEditor((editor) => editor.notice)
  const held = useEditor(holdsSelecting)
  const does = useStatus('ends', 'touch')
  const needsStop = useNeedsStop()
  if (!notice && !held && !needsStop) return null
  return (
    <div className="saying" data-lies-over="said">
      {notice ? <Notice text={notice} /> : <span>{held ? does : REPEATS}</span>}
      {(held || needsStop) && (
        <Tool id={held ? 'select' : 'repeat'} run={props.run} text="Stop" />
      )}
      {notice && isOfSound(notice) && (
        <Opener popover="help" className="tool">
          Help
        </Opener>
      )}
      <Offer run={props.run} />
    </div>
  )
}

// The line at the bottom: the mode, as many of the hints of what its keys do
// as there is room for, where the selection is, and anything that needs saying.
// What the control under the pointer says of itself takes the place of the
// hints, and of a notice for as long as the pointer is there. The mode's word
// stands in a block of the mode's colour and is no key hint, so hiding the
// hints leaves it.
export function StatusLine(props: {
  hints: boolean
  chordKeys: Where['chordKeys']
  playing: boolean
  // Whether the score is from a link and not kept yet.
  linked: boolean
  run: Run
}) {
  const { chordKeys } = props
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  // Read from the whole table of commands, so only when it can differ.
  const hasSeveralWords = useEditor(
    (editor) => whereOf(editor).hasSeveralWords ?? false,
  )
  const comparing = useEditor((editor) => editor.comparing)
  // The keys of the lyric box are not those of the verses' text.
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const isLetters = useEditor(isTyping)
  const notice = useEditor((editor) => editor.notice)
  const isHinting = props.hints && !isTextOpen && !notice
  const hints = useMemo(
    () =>
      isHinting
        ? hintsIn({
            mode,
            instrument,
            hasSeveralWords,
            chordKeys,
            isTyping: isLetters,
            comparing,
          })
        : undefined,
    [
      isHinting,
      mode,
      instrument,
      hasSeveralWords,
      chordKeys,
      isLetters,
      comparing,
    ],
  )
  // A finger is told what a tap does, and a keyboard its keys.
  const by = pressedBy()
  const word = useStatus('word', by)
  const isSelecting = useStatus('isSelecting', by)
  const part = useStatus('part', by)
  const detail = useStatus('detail', by)
  const does = useStatus('does', by)
  const ends = useStatus('ends', by)
  const held = useEditor(holdsSelecting)
  // What is said of the state: of playing before anything else, and
  // nothing while a notice has the line. A drag changes it at every note,
  // so it is no announcement.
  const ofState = does ? (
    <>
      <span className="does">{does} </span>
      {ends}
    </>
  ) : undefined
  const ofScore = props.linked ? NOT_KEPT : undefined
  const isRepeating = useEditor((editor) => editor.passage !== undefined)
  const needsStop = useNeedsStop()
  const ofPassage = needsStop ? REPEATS : REPEATING[by]
  const ofSound = isRepeating ? ofPassage : PLAYING[by]
  const unlessTold = props.playing ? ofSound : (ofState ?? ofScore)
  const said = notice ? undefined : unlessTold
  // Measures says its measures beside its word.
  const measure = useEditor(({ mode, cursor, selection }) => {
    if (mode.name === 'measures') return undefined
    return mode.name === 'notes' ? cursor.measure : selection?.head.measure
  })
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  // The issue where the selection is, in the words of its line in the list.
  const issue = useEditor((editor) => currentIssue(editor)?.says)
  const described = useDescribed(notice)
  const line = useRef<HTMLElement>(null)
  useWholeRow(line, lastHints)
  return (
    <footer className="status" data-notice={notice ? '' : undefined} ref={line}>
      <strong className={isSelecting ? 'mode selecting' : 'mode'}>
        {word}
        {props.linked && ' · From a link'}
        {part && ` · ${part}`}
      </strong>
      {detail && <span className="mode-detail">{detail}</span>}
      {/* The hints keep their room while a control's words stand over them, so
          that the line is as high and no button moves under the pointer. */}
      {(described || (hints && !said)) && (
        <span className="words">
          {hints && !said && (
            <span className="hints">
              {hints.map(({ keys, does }, index) => (
                <span key={does} className="hint">
                  {index > 0 && ' · '}
                  <kbd>{keys}</kbd> {does}
                </span>
              ))}
            </span>
          )}
          {described && <span className="described">{described}</span>}
        </span>
      )}
      <span className="gap" />
      {notice && <Notice text={notice} />}
      {/* A drag changes it at every note, so it is no announcement. */}
      {said && <span className={held ? 'said held' : 'said'}>{said}</span>}
      {needsStop && (
        <span className="offer">
          <Tool id="repeat" run={props.run} text="Stop" />
        </span>
      )}
      <Offer run={props.run} />
      {issue && <span className="issue problem">{issue}</span>}
      {measure !== undefined && (
        <span className="place">
          {numbers[measure] === 0
            ? 'Pickup measure'
            : `Measure ${numbers[measure]} of ${numbers.at(-1)}`}
        </span>
      )}
    </footer>
  )
}
