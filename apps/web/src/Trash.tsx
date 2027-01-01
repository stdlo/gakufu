import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './icons.tsx'
import { RowText, RowWords } from './LibraryRow.tsx'
import { undoEnds } from './stored.ts'

// The question whether to delete for good, under the button of a row that asks
// it: open, or closed, or closed with its line left empty.
type Question = {
  state: 'open' | 'closed' | 'empty'
  // Opens it, or closes it where it is open.
  toggle: () => void
}

const ASKS = 'asks'
// The row of the question whether to empty the trash. Any other is a thing's, by
// its id.
const ALL = 'all'

// The questions of the trash, each by its row. One is open at a time, and no
// answer ever comes to lie where another button was just pressed. So when one
// opens, the line of the one before it stays, empty, as the rows under it would
// otherwise move up. A press anywhere but in these rows closes them all, since
// it may move the rows. So does any change to what `shown` names, which is all
// that the rows would delete: something else would go than was asked about.
function useQuestions(shown: string): (row: string) => Question {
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
      if (target instanceof Element && target.closest(`.${ASKS}`)) return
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

// The button that asks. It stays where it is, and the answer is on a line under
// it, so that no second tap in one place deletes anything.
function Ask(props: { question: Question; className: string; label: string }) {
  const { question, className, label } = props
  return (
    <button
      className={className}
      aria-expanded={question.state === 'open'}
      onClick={({ detail }) => {
        // The second click of a double click leaves it asked.
        if (detail < 2) question.toggle()
      }}
    >
      {label}
    </button>
  )
}

function Answer(props: {
  question: Question
  says: string
  yes: string
  onYes: () => void
}) {
  const { state } = props.question
  if (state === 'closed') return null
  return (
    <p
      className={state === 'empty' ? 'row-note is-empty' : 'row-note'}
      role="status"
    >
      {props.says} <button onClick={props.onYes}>{props.yes}</button>
    </p>
  )
}

const IN_DAYS = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

// The day that a deleted thing goes by itself: “goes tomorrow”. One whose time is
// over goes once what holds it is next opened, or once the server knows of it.
function goesOn(deleted: number): string {
  const end = undoEnds(deleted)
  if (end <= Date.now()) return 'goes soon'
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const days = (midnight(end) - midnight(Date.now())) / (24 * 60 * 60 * 1000)
  return `goes ${IN_DAYS.format(Math.round(days), 'day')}`
}

function inWords(count: number): string {
  return count === 1 ? '1 thing' : `${count} things`
}

const PUT_BACK = 'put-back'
const FOR_GOOD = 'for-good'

type InTrash = {
  id: string
  title: string
  // When it was deleted.
  deleted: number
}

// What was deleted and can still be put back: one row at the foot of what it was
// deleted from, that opens where it stands, as a book does.
export function Trash<Thing extends InTrash>(props: {
  things: Thing[]
  // `mark` is another once anything has changed that would be deleted with it.
  whatIs: (thing: Thing) => {
    sign: IconName
    facts: readonly string[]
    mark: string
  }
  // Whether there is anything left of it to put back.
  canPutBack?: (thing: Thing) => boolean
  // Whether other devices lose some of these with this one.
  goElsewhere?: (things: Thing[]) => boolean
  // Each resolves once what came of it is shown.
  onPutBack: (thing: Thing) => Promise<void>
  onForGood: (things: Thing[]) => Promise<void>
}) {
  const { things, whatIs, canPutBack = () => true } = props
  const [isOpen, setOpen] = useState(false)
  const box = useRef<HTMLDetailsElement>(null)
  const rows = useRef<HTMLUListElement>(null)
  const questionOf = useQuestions(
    things.map((thing) => `${thing.id} ${whatIs(thing).mark}`).join(),
  )
  const all = questionOf(ALL)

  // It is at the foot of the screen as it opens, with what is in it under that.
  useEffect(() => {
    if (isOpen) box.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen])

  // The keyboard goes from a button that is gone with its row to the same one of
  // the next row, or of the one before where that was the last.
  async function take(work: Promise<void>, at: number, button: string) {
    await work
    if (document.activeElement !== document.body) return
    const buttons = rows.current?.querySelectorAll<HTMLElement>(`.${button}`)
    if (buttons) buttons[Math.min(at, buttons.length - 1)]?.focus()
  }

  // What is said before some of these are deleted for good.
  function warning(things: Thing[]): string {
    const they = things.length === 1 ? 'It goes' : 'They go'
    return props.goElsewhere?.(things)
      ? `${they} from your other devices too. This can’t be undone.`
      : 'This can’t be undone.'
  }

  function row(thing: Thing, at: number) {
    const { sign, facts } = whatIs(thing)
    const question = questionOf(thing.id)
    return (
      <li key={thing.id} className={ASKS}>
        <Icon name={sign} />
        <RowWords
          name={thing.title}
          facts={facts}
          goes={goesOn(thing.deleted)}
        />
        <span className="choices">
          {canPutBack(thing) && (
            <button
              className={PUT_BACK}
              onClick={({ detail }) => {
                // The second click of a double click falls on the next row.
                if (detail > 1) return
                void take(props.onPutBack(thing), at, PUT_BACK)
              }}
            >
              Put back
            </button>
          )}
          <Ask
            question={question}
            className={FOR_GOOD}
            label="Delete for good"
          />
        </span>
        <Answer
          question={question}
          says={warning([thing])}
          yes="Yes, delete"
          onYes={() => void take(props.onForGood([thing]), at, FOR_GOOD)}
        />
      </li>
    )
  }

  return (
    <section className="trash" aria-label="Trash">
      <ul className="rows">
        <li>
          <details ref={box} open={isOpen}>
            <summary
              onClick={(event) => {
                event.preventDefault()
                // The second click of a double click leaves it open.
                if (event.detail < 2) setOpen(!isOpen)
              }}
            >
              <RowText
                sign="trash"
                name="Trash"
                facts={[inWords(things.length)]}
              />
              <Icon name="fold" />
            </summary>
            {isOpen && (
              <>
                <div className={ASKS}>
                  <Ask
                    question={all}
                    className="empty-it"
                    label="Empty trash"
                  />
                  <Answer
                    question={all}
                    says={`${inWords(things.length)} will be gone. ${warning(things)}`}
                    yes="Yes, empty"
                    onYes={() => void props.onForGood(things)}
                  />
                </div>
                <ul className="in-trash" ref={rows}>
                  {things.map(row)}
                </ul>
              </>
            )}
          </details>
        </li>
      </ul>
    </section>
  )
}
