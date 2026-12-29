import { TOPICS, type Topic } from './helpTopics.ts'
import { Opener } from './Popover.tsx'

// The entry Help is next to open at: a “?” asks for it, and Help takes it.
let asked: Topic | undefined

export function takeAskedTopic(): Topic | undefined {
  const topic = asked
  asked = undefined
  return topic
}

// The small “?” of a panel, which opens Help at what the panel leaves to it,
// over the panel.
export function HelpAt(props: { topic: Topic }) {
  return (
    <Opener
      popover="help"
      className="help-at"
      label={`Help: ${TOPICS[props.topic].title}`}
      isOver
      onOpening={() => {
        asked = props.topic
      }}
    >
      ?
    </Opener>
  )
}
