import { Suspense, useState, type ComponentType } from 'react'
import { takeAskedTopic } from './HelpAt.tsx'
import type { Topic } from './helpTopics.ts'
import { Popover } from './Popover.tsx'
import type { Run } from './Tool.tsx'

export type HelpEntriesProps = {
  run?: Run | undefined
  // What is typed in its search.
  text: string
  onType: (text: string) => void
  asked: Topic | undefined
}

// Help's popover. What it holds is read from the table of every command,
// which is most of the editor, so the library hands it `Entries` that are
// fetched once Help is opened: the popover is there from the start, and
// says that they are being fetched until they come.
export function Help(props: {
  run?: Run
  Entries: ComponentType<HelpEntriesProps>
}) {
  const { Entries } = props
  const [text, setText] = useState('')
  // The entry a panel's “?” asked for, open and in sight until Help closes.
  const [asked, setAsked] = useState<Topic>()
  return (
    <Popover
      id="help"
      title="Help"
      isWide
      onOpen={() => {
        const topic = takeAskedTopic()
        if (!topic) return
        // A search would hide the entry.
        setText('')
        setAsked(topic)
      }}
      onClose={() => setAsked(undefined)}
    >
      <Suspense fallback={<p role="status">Fetching Help.</p>}>
        <Entries run={props.run} text={text} onType={setText} asked={asked} />
      </Suspense>
    </Popover>
  )
}
