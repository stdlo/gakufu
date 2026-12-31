import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { askedEntry } from './helpOn.ts'
import { loadHelpEntries } from './lazy.ts'
import { hasOpened, isUnderTools } from './leaving.ts'
import { Popover } from './Popover.tsx'
import type { Run } from './Tool.tsx'

export type HelpEntriesProps = {
  run?: Run | undefined
  // What is typed in Help's search.
  text: string
  // What it is opened at, by the entry's name.
  about: string | undefined
  // Which opening of Help this is, counted from its first.
  opening: number
}

// What Help holds, for a screen that has it fetched as Help is first opened, and
// again each time until it has come. `onRefused` is told why it has not.
export function useHelpEntries(onRefused: (why: string) => void): {
  Entries: ComponentType<HelpEntriesProps> | undefined
  fetchEntries: () => void
} {
  const [Entries, setEntries] = useState<ComponentType<HelpEntriesProps>>()
  function fetchEntries() {
    if (Entries) return
    loadHelpEntries().then(
      (Fetched) => setEntries(() => Fetched),
      (error: unknown) =>
        onRefused(error instanceof Error ? error.message : String(error)),
    )
  }
  return { Entries, fetchEntries }
}

// Has `?` and `F1` open Help, on a screen whose keys are in no table of
// commands. What is typed into a field keeps its `?`. A screen that the tools stand
// over hears neither.
export function useHelpKeys({ isOff = false, isOfTools = false } = {}): void {
  useEffect(() => {
    if (isOff) return undefined
    function onKeyDown(event: KeyboardEvent) {
      const { key, target } = event
      if (event.ctrlKey || event.metaKey || event.altKey || hasOpened()) return
      if (isUnderTools() && !isOfTools) return
      const isTyped =
        target instanceof Element &&
        target.closest('input:not([type=range]), select, textarea') !== null
      if (key !== 'F1' && (key !== '?' || isTyped)) return
      event.preventDefault()
      document.getElementById('help')?.showPopover()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOff, isOfTools])
}

// Help's popover. What it holds is read from the table of every command,
// which is most of the editor, so the library hands it `Entries` once they
// are fetched: the popover and its search are there from the start, where
// the keyboard goes, and until the entries come it says that they are
// being fetched, or `refusal` says why they were not.
export function Help(props: {
  run?: Run
  Entries: ComponentType<HelpEntriesProps> | undefined
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  const { Entries } = props
  const [text, setText] = useState('')
  // The entry of what was on the screen, open and in sight until Help closes.
  const [about, setAbout] = useState<string>()
  const [opening, setOpening] = useState(0)
  return (
    <Popover
      id="help"
      title="Help"
      isWide
      refusal={props.refusal}
      onOpen={() => {
        props.onOpen?.()
        setOpening((before) => before + 1)
        setAbout(askedEntry())
      }}
      onClose={() => {
        props.onClose?.()
        // The next time it opens at an entry, which a search would hide.
        setText('')
        setAbout(undefined)
      }}
    >
      <input
        type="search"
        aria-label="Search Help"
        placeholder="A note, a rest, a key…"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {Entries ? (
        <Entries run={props.run} text={text} about={about} opening={opening} />
      ) : (
        !props.refusal && <p role="status">Fetching Help.</p>
      )}
    </Popover>
  )
}

// Help on a screen that has nothing else to do as it opens: its keys, what it
// holds, fetched as it is first opened, and why that has not come. It is off
// while the screen is at something that only a press of its own ends.
export function HelpWithKeys(props: { isOff?: boolean; isOfTools?: boolean }) {
  const [refusal, setRefusal] = useState<string>()
  const { Entries, fetchEntries } = useHelpEntries(setRefusal)
  useHelpKeys(props)
  return (
    <Help
      Entries={Entries}
      refusal={
        refusal && (
          <p className="problem" role="alert">
            {refusal}
          </p>
        )
      }
      onOpen={() => {
        setRefusal(undefined)
        fetchEntries()
      }}
    />
  )
}
