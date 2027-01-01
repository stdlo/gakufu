import { useState } from 'react'
import { useCircle } from './circle/hasCircle.ts'
import { useTried } from './features.ts'
import {
  ENTRIES,
  TOPIC_NAMES,
  type HelpEntry,
  type Topic,
} from './helpEntries.ts'
import { isFound, keysHere } from './helpTold.ts'
import { commandById, type Where } from './lookup.ts'
import { Icon } from './icons.tsx'
import type { HelpEntriesProps } from './HelpPopover.tsx'
import { useHasKeyboard } from './pointer.ts'
import { Opener } from './Popover.tsx'
import { SOURCE } from './SourceLink.tsx'
import { SoundState } from './SoundState.tsx'
import { keepFocus } from './keepFocus.ts'
import { hint } from './Tool.tsx'

// What an entry shows besides its lines, which the screen Help is on gives it.
type Told = Pick<HelpEntriesProps, 'opening' | 'underPdf'>

function isEntry(name: string | undefined): name is HelpEntry {
  return name !== undefined && name in ENTRIES
}

// What an entry says. That of the sounds has the state the sound is in, for a
// score that stays silent, as it is at this opening of Help.
function Lines(props: { entry: HelpEntry; told: Told }) {
  return (
    <>
      {ENTRIES[props.entry].lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {props.entry === 'sounds' && <SoundState key={props.told.opening} />}
      {props.entry === 'pdf' && props.told.underPdf}
    </>
  )
}

// The entry of where Help was asked for, open, with the keys that work there.
function Here(props: {
  entry: HelpEntry
  where: Where | undefined
  told: Told
}) {
  const { entry, where } = props
  const keys = where ? keysHere(entry, where) : []
  return (
    <section id={`help-${entry}`}>
      <h3>{ENTRIES[entry].title}</h3>
      <Lines entry={entry} told={props.told} />
      {keys.length > 0 && (
        <>
          <h3>Keys here</h3>
          <ul className="help-rows" aria-label="Keys here">
            {keys.map(({ does, keys }) => (
              <li key={does}>
                <span>{does}</span>
                <small>
                  {keys.map((told) => (
                    <kbd key={told}>{told}</kbd>
                  ))}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// An entry of the list, closed until it is pressed. Its lines are there once
// it is open, so that the state of the sound is read only when it is shown.
function Folded(props: { topic: Topic; told: Told }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <details
      id={`help-${props.topic}`}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{ENTRIES[props.topic].title}</summary>
      {isOpen && <Lines entry={props.topic} told={props.told} />}
    </details>
  )
}

// What Help holds: the entry of what is on the screen, and where a score is
// open that of its mode with the keys that work there, which are for whoever
// has a keyboard. Under them is the list of the other entries, closed. A search
// shows the entries that have its words, open. `about` names what is on the
// screen, and `where` is where the editor is.
export function HelpEntries(props: HelpEntriesProps) {
  const { where, text, about, ...told } = props
  const usesCircle = useCircle()
  const isCircleOffered = useTried('circleMenu')
  const isCompareOffered = useTried('compareMeasures')
  const hasKeyboard = useHasKeyboard()
  if (text.trim() !== '') {
    // An entry on what is being tried is for whoever is offered that.
    const untold: HelpEntry[] = [
      ...(isCircleOffered ? [] : (['circle'] as const)),
      ...(isCompareOffered ? [] : (['comparing'] as const)),
    ]
    const found = (Object.keys(ENTRIES) as HelpEntry[]).filter(
      (entry) => !untold.includes(entry) && isFound(entry, text),
    )
    return (
      <>
        {found.map((entry) => (
          <section key={entry}>
            <h3>{ENTRIES[entry].title}</h3>
            <Lines entry={entry} told={told} />
          </section>
        ))}
        {found.length === 0 && <p>Nothing here has those words.</p>}
      </>
    )
  }
  const asked = about === 'touch' && usesCircle ? 'circle' : about
  const here = [
    ...(isEntry(asked) ? [asked] : []),
    ...(where && hasKeyboard && where.mode !== asked ? [where.mode] : []),
  ]
  return (
    <>
      {here.map((entry) => (
        <Here key={entry} entry={entry} where={where} told={told} />
      ))}
      {here.length > 0 && <h3>More</h3>}
      {TOPIC_NAMES.filter((topic) => !here.includes(topic)).map((topic) => (
        <Folded key={topic} topic={topic} told={told} />
      ))}
      <p className="manual">
        <a href={`${SOURCE}#using-it`} target="_blank" rel="noopener">
          The whole manual
        </a>
      </p>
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
      says={hint(commandById('help'))}
      onPointerDown={keepFocus}
    >
      <Icon name="help" />
      <span>Help</span>
    </Opener>
  )
}
