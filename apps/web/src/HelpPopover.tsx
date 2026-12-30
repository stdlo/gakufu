import { useState, type ComponentType, type ReactNode } from 'react'
import { takeAskedTopic } from './HelpAt.tsx'
import type { Topic } from './helpTopics.ts'
import { Popover } from './Popover.tsx'
import type { Run } from './Tool.tsx'

export type HelpEntriesProps = {
  run?: Run | undefined
  // What is typed in Help's search.
  text: string
  asked: Topic | undefined
  // Which opening of Help this is, counted from its first.
  opening: number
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
  // The entry a panel's “?” asked for, open and in sight until Help closes.
  const [asked, setAsked] = useState<Topic>()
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
        const topic = takeAskedTopic()
        if (!topic) return
        // A search would hide the entry.
        setText('')
        setAsked(topic)
      }}
      onClose={() => {
        props.onClose?.()
        setAsked(undefined)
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
        <Entries run={props.run} text={text} asked={asked} opening={opening} />
      ) : (
        !props.refusal && <p role="status">Fetching Help.</p>
      )}
    </Popover>
  )
}
