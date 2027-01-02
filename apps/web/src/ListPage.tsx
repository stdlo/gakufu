import { useEffect, useRef, useState } from 'react'
import { BackLink } from './BackLink.tsx'
import { changeList, listScores, loadList, type Listed } from './db.ts'
import { FootBar } from './FootBar.tsx'
import { HelpWithKeys } from './HelpPopover.tsx'
import { Icon } from './icons.tsx'
import { loadPages } from './lazy.ts'
import {
  listAddress,
  scoresOf,
  withoutScore,
  withScore,
  withScoreAt,
  type ScoreList,
} from './lists.ts'
import { typedOver } from './names.ts'
import { Options, OptionsOpener, WaysByTouch } from './Options.tsx'
import { onSynced } from './place.ts'
import { keepPlace } from './places.ts'
import { usePointer } from './pointer.ts'
import { Opener, Popover } from './Popover.tsx'
import { ScrollBox } from './ScrollBox.tsx'
import { useBoxesLeftBefore } from './takenBefore.ts'

const ADD = 'add-to-list'

// The name as its box holds it at first.
function nameBox(name: string) {
  const { value, ...rest } = typedOver(name)
  return { ...rest, defaultValue: value }
}

// A list's own page: its name, and its scores in their order, each opened in the
// list from here, moved by its handle, or taken out. Add has the rest of the
// library, to add from, and Read opens the first. They stand in the one row at the
// top, or for a finger on the bar at the foot, as on every screen.
export function ListPage(props: { id: string }) {
  const { id } = props
  const [list, setList] = useState<ScoreList>()
  const [library, setLibrary] = useState<Listed[]>([])
  const [problem, setProblem] = useState<string>()
  // The score whose handle a pointer has hold of.
  const [dragged, setDragged] = useState<string>()
  const rows = useRef<HTMLOListElement>(null)
  // The score whose handle the keyboard is to stay on once it has moved.
  const moved = useRef<string>(undefined)
  useBoxesLeftBefore()
  const isByTouch = usePointer() === 'touch'

  useEffect(() => {
    Promise.all([loadList(id), listScores()])
      .then(([stored, scores]) => {
        // A list that was deleted in another tab is gone from here too.
        if (!stored) return location.replace('#/')
        document.title = `${stored.name} · Gakufu`
        setList(stored)
        setLibrary(scores)
      })
      .catch(refuse)
  }, [id])

  // What syncing with a place brought or took away is shown as it comes.
  // The list itself is this browser's alone.
  useEffect(() => onSynced(() => void listScores().then(setLibrary)), [])

  useEffect(() => {
    if (!moved.current) return
    rows.current
      ?.querySelector<HTMLElement>(`[data-score="${moved.current}"] .handle`)
      ?.focus()
    moved.current = undefined
  })

  function refuse(error: unknown) {
    setProblem(
      'The list could not be stored. ' +
        (error instanceof Error ? error.message : String(error)),
    )
  }

  // Shows a change at once, and stores it as a change to the list as it is
  // then stored, which another tab may have changed.
  function change(made: (list: ScoreList) => ScoreList) {
    setProblem(undefined)
    setList((shown) => shown && made(shown))
    changeList(id, made).catch(refuse)
  }

  // A book's pieces have its name in theirs, so they are renamed with it.
  async function rename(name: string) {
    if (!list?.book) return change((shown) => ({ ...shown, name }))
    setProblem(undefined)
    try {
      const { renameBook } = await loadPages()
      await renameBook(id, name)
      setList({ ...list, name })
      setLibrary(await listScores())
    } catch (error) {
      refuse(error)
    }
  }

  if (!list) {
    return problem ? (
      <main className="library">
        <ScrollBox>
          <p className="problem" role="alert">
            {problem}
          </p>
        </ScrollBox>
      </main>
    ) : null
  }

  const scores = scoresOf(list, library)
  const [first] = scores
  const others = library
    .filter(({ id, deleted }) => !list.scores.includes(id) && !deleted)
    // A song is no piece of a book, and all of a book's pages are in it already.
    .filter(({ id, song }) => !list.book || (!song && id !== list.book.whole))
    .toSorted((a, b) => b.updated - a.updated)

  // The score whose row a pointer is over.
  function scoreUnder(event: React.PointerEvent): string | undefined {
    const row = [...(rows.current?.children ?? [])].find((one) => {
      const { top, bottom } = one.getBoundingClientRect()
      return event.clientY >= top && event.clientY < bottom
    })
    return row instanceof HTMLElement ? row.dataset.score : undefined
  }

  // A dragged score takes the place of each score its handle is drawn over.
  function drag(event: React.PointerEvent, score: string) {
    const over = scoreUnder(event)
    if (!over || over === score) return
    change((shown) => withScoreAt(shown, score, over))
  }

  function step(event: React.KeyboardEvent, index: number) {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
    const score = scores[index]
    const place = by === undefined ? undefined : scores[index + by]
    if (!score || !place) return
    event.preventDefault()
    moved.current = score.id
    change((shown) => withScoreAt(shown, score.id, place.id))
  }

  const read = first && (
    <button
      className="tool"
      onClick={() => {
        // A list is read from its start.
        keepPlace(first.id, undefined)
        location.hash = listAddress(id, first.id)
      }}
    >
      <Icon name="book" />
      <span>Read</span>
    </button>
  )
  const add = (
    <Opener popover={ADD} className="tool primary" isOff={others.length === 0}>
      <Icon name="plus" />
      <span>Add</span>
    </Opener>
  )
  return (
    <main className="library list-page" data-help="lists">
      <header className="bar top" data-bare={isByTouch || undefined}>
        <BackLink back={undefined} />
        <input
          aria-label="Name"
          {...nameBox(list.name)}
          maxLength={80}
          autoComplete="off"
          onBlur={(event) => {
            const name = event.target.value.trim()
            if (!name) event.target.value = nameBox(list.name).defaultValue
            else if (name !== list.name) void rename(name)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        {!isByTouch && (
          <>
            {read}
            {add}
          </>
        )}
        <OptionsOpener isNamed />
      </header>
      <ScrollBox>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <ol
          className="rows"
          ref={rows}
          // The list has the pointer from when a handle is pressed: a row
          // that moves would lose it.
          onPointerMove={(event) => {
            if (dragged) drag(event, dragged)
          }}
          onLostPointerCapture={() => setDragged(undefined)}
        >
          {scores.map((stored, index) => (
            <li
              key={stored.id}
              data-score={stored.id}
              className={dragged === stored.id ? 'dragged' : undefined}
            >
              <button
                className="handle"
                aria-label={`Move ${stored.title}`}
                aria-description="Drag, or ↑ and ↓"
                onKeyDown={(event) => step(event, index)}
                onPointerDown={(event) => {
                  rows.current?.setPointerCapture(event.pointerId)
                  setDragged(stored.id)
                }}
              >
                <Icon name="grip" />
              </button>
              <a href={listAddress(id, stored.id)}>
                <span className="title">{stored.title}</span>
                <span className="detail">
                  {index + 1} of {scores.length}
                </span>
              </a>
              <button
                aria-label={`Remove ${stored.title}`}
                onClick={() =>
                  change((shown) => withoutScore(shown, stored.id))
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
        {scores.length === 0 && <p className="empty">Nothing here yet.</p>}
      </ScrollBox>
      {isByTouch && (
        <div className="foot">
          <div className="under-score" data-over-page>
            <FootBar label="List">
              {read}
              {add}
            </FootBar>
          </div>
        </div>
      )}
      <Popover id={ADD} title="Add">
        <ul className="pieces">
          {others.map((stored) => (
            <li key={stored.id}>
              <button
                className="tool"
                aria-label={`Add ${stored.title}`}
                onClick={() => change((shown) => withScore(shown, stored.id))}
              >
                <Icon name="plus" />
                {stored.title}
              </button>
            </li>
          ))}
        </ul>
      </Popover>
      <Options ways={<WaysByTouch />} />
      <HelpWithKeys />
    </main>
  )
}
