import { useEffect, useState, type ReactNode } from 'react'

// The rows that stand for what was deleted, while it can be put back.

// The question of one row, whether to delete for good: open, or closed, or
// closed with its line left empty.
type Question = {
  state: 'open' | 'closed' | 'empty'
  // Opens it, or closes it where it is open.
  toggle: () => void
}

const ROW = 'deleted-row'

// The questions of the rows that delete scores for good, each by its row.
// One is open at a time, and no answer ever comes to lie where another button
// was just pressed. So when one opens, the line of the one before it stays,
// empty, as the rows under it would otherwise move up. A press anywhere but
// in these rows closes them all, since it may move the rows. So does any
// change to what `shown` names, which is all that the rows would delete:
// something else would go than was asked about.
export function useQuestions(shown: string): (row: string) => Question {
  // The rows whose question has been opened, the last of them being open.
  const [asked, setAsked] = useState<{ shown: string; rows: string[] }>({
    shown,
    rows: [],
  })
  if (asked.shown !== shown) setAsked({ shown, rows: [] })

  const isAsking = asked.rows.length > 0
  useEffect(() => {
    if (!isAsking) return undefined
    const close = ({ target }: MouseEvent) => {
      if (target instanceof Element && target.closest(`.${ROW}`)) return
      setAsked((now) => ({ ...now, rows: [] }))
    }
    document.addEventListener('click', close, true)
    return () => document.removeEventListener('click', close, true)
  }, [isAsking])

  function stateOf(row: string): Question['state'] {
    if (asked.rows.at(-1) === row) return 'open'
    return asked.rows.includes(row) ? 'empty' : 'closed'
  }

  return (row) => ({
    state: stateOf(row),
    toggle: () =>
      setAsked((now) => ({
        ...now,
        rows:
          now.rows.at(-1) === row
            ? []
            : [...now.rows.filter((other) => other !== row), row],
      })),
  })
}

// The id of the button that asks whether to delete a score for good.
export function forGoodId(score: string): string {
  return `for-good-${score}`
}

// What is deleted for good can't be put back, so that is asked first, in the
// row. The button pressed stays where it is and the answer is on a line
// under it, so that no second tap in one place deletes anything.
function Row(props: {
  says: string
  // The button that puts it back.
  undo?: ReactNode
  // The question whether to delete it for good, its answer, and what that
  // does. A list has none, since nothing of it is stored any longer.
  forGood?: Question & { id?: string; answer: string; onYes: () => void }
}) {
  const { forGood } = props
  return (
    <li className={forGood && ROW}>
      <p className="row-note" role="status">
        {props.says}
        <span className="choices">
          {props.undo}
          {forGood && (
            <button
              id={forGood.id}
              aria-expanded={forGood.state === 'open'}
              onClick={({ detail }) => {
                // The second click of a double click leaves it asked.
                if (detail < 2) forGood.toggle()
              }}
            >
              Delete for good
            </button>
          )}
        </span>
      </p>
      {forGood && forGood.state !== 'closed' && (
        <p
          className={
            forGood.state === 'empty' ? 'row-note is-empty' : 'row-note'
          }
          role="status"
        >
          This can’t be undone.{' '}
          <button onClick={forGood.onYes}>{forGood.answer}</button>
        </p>
      )}
    </li>
  )
}

// One deleted score, book, or list. The keyboard goes to Undo when it was
// deleted just now.
export function DeletedRow(props: {
  title: string
  // How many pieces went with it, for a book.
  pieces?: number | undefined
  isJustNow: boolean
  onUndo: () => void
  forGood?: Question & { id: string; onYes: () => void }
}) {
  const { title, pieces, forGood } = props
  return (
    <Row
      says={`Deleted “${title}”${pieces ? `, ${pieces} pieces` : ''}.`}
      undo={
        <button autoFocus={props.isJustNow} onClick={props.onUndo}>
          Undo
        </button>
      }
      forGood={forGood && { ...forGood, answer: 'Yes, delete' }}
    />
  )
}

// All the deleted scores that have a row, to be deleted for good at once.
export function AllDeletedRow(props: {
  count: number
  forGood: Question & { onYes: () => void }
}) {
  return (
    <Row
      says={`All ${props.count} deleted scores`}
      forGood={{ ...props.forGood, answer: 'Yes, delete all' }}
    />
  )
}
