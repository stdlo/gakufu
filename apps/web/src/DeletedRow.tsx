import { useState, type ReactNode } from 'react'

// The rows that stand for what was deleted, while it can be put back.

// What is deleted for good can't be put back, so that is asked first, in the
// row. The button pressed stays where it is and the answer is on a line
// under it, so that no second tap in one place deletes anything.
function Row(props: {
  says: string
  // The button that puts it back.
  undo?: ReactNode
  // The answer that deletes it for good, and what that does. A list has
  // none, since nothing of it is stored any longer.
  forGood?: { answer: string; run: () => void }
}) {
  const { forGood } = props
  const [isAsking, setAsking] = useState(false)
  return (
    <li>
      <p className="row-note" role="status">
        {props.says}
        <span className="choices">
          {props.undo}
          {forGood && (
            <button
              aria-expanded={isAsking}
              onClick={({ detail }) => {
                // The second click of a double click leaves it asked.
                if (detail < 2) setAsking(!isAsking)
              }}
            >
              Delete for good
            </button>
          )}
        </span>
      </p>
      {forGood && isAsking && (
        <p className="row-note" role="status">
          This can’t be undone.{' '}
          <button onClick={forGood.run}>{forGood.answer}</button>
        </p>
      )}
    </li>
  )
}

// One deleted score or list. The keyboard goes to Undo when it was deleted
// just now.
export function DeletedRow(props: {
  title: string
  isJustNow: boolean
  onUndo: () => void
  onForGood?: () => void
}) {
  const { onForGood } = props
  return (
    <Row
      says={`Deleted “${props.title}”.`}
      undo={
        <button autoFocus={props.isJustNow} onClick={props.onUndo}>
          Undo
        </button>
      }
      forGood={onForGood && { answer: 'Yes, delete', run: onForGood }}
    />
  )
}

// All the deleted scores that have a row, to be deleted for good at once.
export function AllDeletedRow(props: { count: number; onForGood: () => void }) {
  return (
    <Row
      says={`All ${props.count} deleted scores`}
      forGood={{ answer: 'Yes, delete all', run: props.onForGood }}
    />
  )
}
