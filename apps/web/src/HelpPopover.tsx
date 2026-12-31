import { useState, type ComponentType, type ReactNode } from 'react'
import { askedEntry } from './helpOn.ts'
import { loadHelpEntries } from './lazy.ts'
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
