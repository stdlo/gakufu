import { useEffect, useState } from 'react'
import { listOpener, nearestFirst, placeInWords } from './buttonPlaces.ts'
import { isTypedTold, typedName } from './choices.ts'
import { useCircle } from './circle/hasCircle.ts'
import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import { MODE_WORD, type ModeName } from './editor.ts'
import { useTried } from './features.ts'
import {
  keysTold,
  LINES,
  linesFound,
  otherKeysTold,
  topicsFound,
  type Line,
} from './helpLines.ts'
import { TOPIC_LINES } from './helpTopicLines.ts'
import { TOPIC_NAMES, TOPICS, type Topic } from './helpTopics.ts'
import { KIND_WORD, KINDS } from './kinds.ts'
import { buttonWord, commandById, nameTold, offeredWhen } from './lookup.ts'
import { Icon } from './icons.tsx'
import type { HelpEntriesProps } from './HelpPopover.tsx'
import { Opener } from './Popover.tsx'
import { useSettings } from './settings.ts'
import { SoundState } from './SoundState.tsx'
import { keepFocus } from './keepFocus.ts'
import { CommandTool, hint } from './Tool.tsx'
import { pressedBy, useHasKeyboard } from './pointer.ts'

// What each mode is for, in the order they are learned.
const MODE_USE: [ModeName, string][] = [
  ['view', 'Reading and playing. Nothing you press or click changes it.'],
  ['normal', 'Keys and the pointer move, select, and change what is selected.'],
  [
    'notes',
    'Letters write notes, and so does a click on a staff. One on a head selects it.',
  ],
  ['measures', 'Whole measures are selected, to copy, delete, or repeat.'],
  ['fingers', 'A digit fingers the selected note and goes on to the next.'],
  ['lyrics', 'Words are typed under the notes.'],
  ['chords', 'Chord symbols are typed over the notes.'],
]

function idsOf(start: string): string[] {
  return COMMANDS.flatMap(({ id }) => (id?.startsWith(start) ? [id] : []))
}

const LENGTH_IDS = idsOf('length-')

// The one thing done first that is told in several ways side by side, by
// `WaysToSelect`.
const SELECT_SEVERAL = 'Select several notes'

// What is done first, each with the commands that do it.
const FIRST: [string, string[]][] = [
  ['Turn editing on', ['edit']],
  ['Select a note: click or tap it, or go to it', ['previous', 'next']],
  ['Change its pitch', ['up', 'down']],
  ['Change its length', LENGTH_IDS],
  ['Delete it', ['delete']],
  ['Write notes', ['notes']],
  ['Take back a mistake', ['undo']],
  ['Put back what was taken back', ['redo']],
  [SELECT_SEVERAL, []],
  ['Change many lengths at once: select, then a length', LENGTH_IDS],
  ['Hold notes through their rests: select them, then', ['holdThrough']],
  ['Select whole measures', ['measures']],
  ['Copy notes: select, copy, select the place, paste', ['copy', 'paste']],
  ['Add a measure', ['addMeasure']],
  ['Type a key, a time, or a tempo, as “key G”', ['line']],
  [
    'Change the clef at a note: select it, then “Clef from here”',
    idsOf('clef-'),
  ],
  ['Write a passage an octave away, under an 8va line', ['octave-line-8va']],
  ['Hear it', ['play']],
  ['Set how fast it plays, and the tempo it opens at', ['startingTempo']],
  ['Hear some measures round and round: select them, then', ['repeat']],
  ['Choose the sound a part is played in', idsOf('sound-')],
  ['Send the score to someone', ['shareLink']],
]

// What is begun in the library, each with the button there that opens it.
const IN_LIBRARY: [string, string][] = [
  ['Bring a tab from its page on Ultimate Guitar', 'Paste a tab'],
  ['Read the music of a PDF, or of photos of its pages', 'Import PDF'],
]

// Where a command's button stands, with the mode it needs when it has one. A
// finger is told a place that has the way there in it.
function buttonTold(command: Command): string | undefined {
  const via = command.via ? commandById(command.via) : command
  const place = placeInWords(via)
  if (!place) return undefined
  const named = command.via ? `“${buttonWord(via)}”, ` : ''
  const when = pressedBy() === 'keys' ? offeredWhen(via) : undefined
  const needsMode = when !== undefined && when !== 'while editing'
  return `${named}${place}${needsMode ? `, ${when}` : ''}`
}

// The commands for whoever has a keyboard: the typed line, the list of keys,
// musical typing with what is in it, and the ways back to Normal.
const FOR_KEYBOARD = ['line', 'keys', 'typing', 'normal', 'back']

function isForKeyboard({ commands }: Line): boolean {
  return commands.some(
    ({ id = '', typing }) => typing || FOR_KEYBOARD.includes(id),
  )
}

// What is typed on the line to run a command: its own word, or its choice's
// word and what follows it.
function typedTold({ commands }: Line): string | undefined {
  const [first] = commands
  if (!first || !isTypedTold(first)) return undefined
  const typed = typedName(first)
  if (first.oneOf) return `:${typed.split(' ')[0]} …`
  return first.ask ? `:${typed} …` : `:${typed}`
}

function Row(props: { line: Line }) {
  const { line } = props
  const { arrows } = useSettings()
  const [first] = line.commands
  if (!first) return null
  const keys = keysTold(line.commands, arrows)
  const button = nearestFirst([...line.commands, ...line.also])
    .map(buttonTold)
    .find((told) => told !== undefined)
  const typed = typedTold(line)
  return (
    <li>
      <span>{line.commands.length === 1 ? nameTold(first) : line.title}</span>
      <small>
        {keys && <kbd>{keys}</kbd>}
        {otherKeysTold(line, arrows).map((told) => (
          <kbd key={told}>{told}</kbd>
        ))}
        {button && <span className="where">{button}</span>}
        {typed && <code className="typed">{typed}</code>}
      </small>
    </li>
  )
}

// The keys of what is done first, and where its button stands, with the
// button's name when it is one command's.
function First(props: { commands: Command[] }) {
  const { arrows } = useSettings()
  const [first] = props.commands
  if (!first) return null
  const isOne = props.commands.length === 1
  const place = nearestFirst(props.commands)
    .map(placeInWords)
    .find((told) => told !== undefined)
  const keys = keysTold(props.commands, arrows)
  return (
    <small>
      {keys && <kbd>{keys}</kbd>}
      {place && (
        <span className="where">
          {isOne && `“${buttonWord(first)}”, `}
          {place}
        </span>
      )}
    </small>
  )
}

// The ways to select several notes side by side, for a mouse, the arrows,
// the home row, and a finger, with their keys read from the table of
// commands.
function WaysToSelect() {
  const { arrows } = useSettings()
  const run = [commandById('selectBack'), commandById('selectOn')]
  const select = commandById('select')
  const letters = ['previous', 'next']
    .map((id) => commandById(id).alsoKey)
    .join(' ')
  return (
    <small>
      <span className="where">
        Mouse: drag across them, or click the last one with Shift held
      </span>
      <span className="where">
        Arrows: <kbd>{keysTold(run, arrows)}</kbd>
      </span>
      <span className="where">
        Home row: <kbd>{keysTold([select], arrows)}</kbd>, then{' '}
        <kbd>{letters}</kbd>
      </span>
      <span className="where">
        Touch: draw across them, or {listOpener()}, “{select.title}”, then tap
        the last one
      </span>
    </small>
  )
}

// One entry of how things work, under its title. That of a silent score has
// the state the sound is in as the entry is opened, or as Help is opened
// again with the entry still open.
function Entry(props: { topic: Topic; isOpen: boolean; opening: number }) {
  const [isShown, setShown] = useState(false)
  return (
    <details
      id={`help-${props.topic}`}
      open={props.isOpen}
      onToggle={(event) => setShown(event.currentTarget.open)}
    >
      <summary>{TOPICS[props.topic].title}</summary>
      {TOPIC_LINES[props.topic].map((line) => (
        <p key={line}>{line}</p>
      ))}
      {props.topic === 'silence' && isShown && (
        <SoundState key={props.opening} />
      )}
    </details>
  )
}

// What Help holds. Where everything is: what each mode is for, and each kind
// of thing with its key, its button, and its typed word side by side. All of
// it is read from the table of commands, so it says what the keys and the
// bars do. `run` is what runs a command where a score is open. `about` is the
// entry of what is on the screen, open and in sight.
export function HelpEntries(props: HelpEntriesProps) {
  const { run, text, about, opening } = props
  const { arrows } = useSettings()
  const usesCircle = useCircle()
  const isCircleOffered = useTried('circleMenu')
  useEffect(() => {
    if (about) document.getElementById(`help-${about}`)?.scrollIntoView()
  }, [about])
  const isCompareOffered = useTried('compareMeasures')
  // An entry on what is being tried is for whoever is offered that.
  const untold: Topic[] = [
    ...(isCircleOffered ? [] : (['circle'] as const)),
    ...(isCompareOffered ? [] : (['comparing'] as const)),
  ]
  const isTold = (topic: Topic) => !untold.includes(topic)
  const topics = topicsFound(text).filter(isTold)
  // A finger is not offered the typed line, and moves a note only with the
  // circle: without it, one drawn up or down a note scrolls the page.
  const isByTouch = pressedBy() === 'touch'
  const hasDrag = !isByTouch || usesCircle
  // Without a keyboard no mode is met, and no command is for its keys.
  const hasKeyboard = useHasKeyboard()
  const isUsed = (line: Line) => hasKeyboard || !isForKeyboard(line)
  const found = linesFound(text)?.filter(isUsed)
  const first = FIRST.filter(([, ids]) => !isByTouch || !ids.includes('line'))
  return (
    <>
      {found ? (
        <>
          <ul className="help-rows" aria-label="Found">
            {found.map((line) => (
              <Row key={line.title} line={line} />
            ))}
            {found.length === 0 && topics.length === 0 && (
              <li>Nothing here has those words.</li>
            )}
          </ul>
          {topics.map((topic) => (
            <Entry key={topic} topic={topic} isOpen opening={opening} />
          ))}
        </>
      ) : (
        <>
          <h3>First things</h3>
          <ol className="help-rows">
            {first.map(([what, ids]) => (
              <li key={what}>
                <span>
                  {what}
                  {hasDrag && ids.includes('up') && ', or drag it up or down'}
                </span>
                {what === SELECT_SEVERAL ? (
                  <WaysToSelect />
                ) : (
                  <First commands={ids.map(commandById)} />
                )}
              </li>
            ))}
            {IN_LIBRARY.map(([what, opener]) => (
              <li key={what}>
                <span>{what}</span>
                <small>
                  <span className="where">
                    “{opener}”, in “Import” in the library
                  </span>
                </small>
              </li>
            ))}
          </ol>
          {hasKeyboard && (
            <>
              <h3>Modes</h3>
              <ul className="help-rows">
                {MODE_USE.map(([mode, use]) => {
                  const way = commandById(mode)
                  // Normal is gone back to, a step at a time.
                  const key = mode === 'normal' ? commandById('back') : way
                  return (
                    <li key={mode} id={`help-${mode}`}>
                      <span>
                        <strong>{MODE_WORD[mode]}</strong> {use}
                      </span>
                      <small>
                        <kbd>{keysTold([key], arrows)}</kbd>
                        <span className="where">
                          “{buttonWord(way)}”
                          {pressedBy() === 'keys' && `, ${placeInWords(way)}`}
                        </span>
                      </small>
                    </li>
                  )
                })}
                <li>
                  <span>
                    Esc goes back a step: from one note to its chord, out of
                    selecting, then to Normal, and then to View.
                  </span>
                </li>
                <li>
                  <span>A key that does nothing here says where it works.</span>
                </li>
                <li>
                  <span>Shift with a letter always changes the music.</span>
                </li>
                <li>
                  <span>
                    A plain letter moves or switches a mode. S slurs, T ties,
                    and U undoes.
                  </span>
                </li>
              </ul>
              {run && (
                <CommandTool
                  command={commandById('keys')}
                  run={(command) => {
                    document.getElementById('help')?.hidePopover()
                    run(command)
                  }}
                  text="Every key of this mode"
                />
              )}
            </>
          )}
          <h3>Where each thing is done</h3>
          {KINDS.map((kind) => (
            <details key={kind}>
              <summary>
                {kind === 'modes' && isByTouch
                  ? 'What to change'
                  : KIND_WORD[kind]}
              </summary>
              {kind === 'moving' && (
                <>
                  {hasKeyboard && (
                    <>
                      <p>
                        With several notes selected the status line says Select,
                        and a change is made to all of them.
                      </p>
                      <p>
                        A selection made with Shift or a drag ends at the next
                        plain move. One held with “{commandById('select').title}
                        ” grows until Esc.
                      </p>
                    </>
                  )}
                  <p>A double click, or two taps, selects a note’s measure.</p>
                </>
              )}
              {kind === 'files' && (
                <p>Files are opened from “Import” in the library.</p>
              )}
              <ul className="help-rows">
                {LINES.filter((line) => line.kind === kind && isUsed(line)).map(
                  (line) => (
                    <Row key={line.title} line={line} />
                  ),
                )}
              </ul>
            </details>
          ))}
          <h3>How things work</h3>
          {TOPIC_NAMES.filter(isTold).map((topic) => (
            <Entry
              key={topic}
              topic={topic}
              isOpen={topic === about}
              opening={opening}
            />
          ))}
        </>
      )}
    </>
  )
}

// The button that opens Help: with its word on a bar, and alone at the end
// of a phone's status line.
export function HelpOpener() {
  return (
    <Opener
      popover="help"
      className="tool help-opener"
      title={hint(commandById('help'))}
      onPointerDown={keepFocus}
    >
      <Icon name="help" />
      <span>Help</span>
    </Opener>
  )
}
