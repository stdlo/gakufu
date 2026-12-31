import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '../../icons.tsx'
import { isPastUndo } from '../../stored.ts'
import { Trash } from '../../Trash.tsx'
import { Undo } from '../../Undo.tsx'
import { holdTake } from './heldTake.ts'
import { Problem } from './Problem.tsx'
import { whyNotRecorded } from './recording.ts'
import {
  changeTake,
  deleteForGood,
  keptTakes,
  roomOf,
  type Take,
} from './takes.ts'

const MADE = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const A_MEGABYTE = 1_000_000

export function clock(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function roomInWords(takes: Take[]): string {
  const megabytes = Math.ceil(roomOf(takes) / A_MEGABYTE)
  const [takesWord, use] =
    takes.length === 1 ? ['take', 'uses'] : ['takes', 'use']
  return `${takes.length} ${takesWord} ${use} ${megabytes} MB on this device.`
}

function titleOf({ worked }: Take): string {
  return worked.title || 'Untitled'
}

function whatIs({ made, seconds, deleted }: Take) {
  const facts = [clock(seconds), MADE.format(made)]
  return { sign: 'speaker', facts, mark: String(deleted) } as const
}

// The takes that are kept, once those are gone that were in the trash for as
// long as it keeps them.
async function takesLeft(): Promise<Take[]> {
  const isOver = ({ deleted }: Take) =>
    deleted !== undefined && isPastUndo(deleted)
  const kept = await keptTakes()
  const over = kept.filter(isOver)
  if (over.length > 0) await deleteForGood(over)
  return kept.filter((take) => !isOver(take))
}

// The takes kept on this device, the newest first, and under them the trash.
export function KeptTakes(props: {
  onOpen: (take: Take) => void
  // It is closed, where it is the one that is open.
  onDelete: (id: string) => void
}) {
  const [takes, setTakes] = useState<Take[]>([])
  // The id of the one deleted last, while Undo stands for it.
  const [justDeleted, setJustDeleted] = useState<string>()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    let isGone = false
    takesLeft()
      .then((left) => {
        if (!isGone) setTakes(left)
      })
      // A browser that keeps nothing for a site has no takes to list.
      .catch(() => undefined)
    return () => {
      isGone = true
    }
  }, [])

  // Settles once the list shows what came of it.
  async function act(work: () => Promise<unknown>) {
    let why: string | undefined
    try {
      await work()
    } catch (error) {
      why = whyNotRecorded(error)
    }
    const left = await takesLeft()
    flushSync(() => {
      setProblem(why)
      setTakes(left)
    })
  }

  function discard({ id }: Take) {
    props.onDelete(id)
    return act(async () => {
      // It is closed in every other tab too.
      const held = await holdTake(id, true)
      await changeTake(id, { deleted: Date.now() }).finally(held?.letGo)
      setJustDeleted(id)
    })
  }

  const putBack = ({ id }: Take) =>
    act(() => changeTake(id, { deleted: undefined }))

  const inTrash = takes.flatMap((take) =>
    take.deleted === undefined
      ? []
      : [{ ...take, title: titleOf(take), deleted: take.deleted }],
  )
  const left = takes.filter(({ deleted }) => deleted === undefined)
  const shown = takes.filter(
    ({ id, deleted }) => deleted === undefined || id === justDeleted,
  )
  return (
    <>
      {shown.length > 0 && (
        <section className="kept-takes" aria-label="Kept takes">
          <ul>
            {shown.map((take) => {
              const { id, made, seconds, deleted } = take
              const title = titleOf(take)
              return (
                <li key={id}>
                  {deleted === undefined ? (
                    <>
                      <button
                        className="kept-take"
                        onClick={() => props.onOpen(take)}
                      >
                        <span className="typed">{title}</span>
                        <span>
                          {MADE.format(made)} · {clock(seconds)}
                        </span>
                      </button>
                      <button
                        className="tool"
                        aria-label={`Delete ${title}`}
                        title="Delete"
                        onClick={() => void discard(take)}
                      >
                        <Icon name="erase" />
                      </button>
                    </>
                  ) : (
                    <Undo
                      what={`“${title}”`}
                      onUndo={() => void putBack(take)}
                      onOver={() => setJustDeleted(undefined)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          {left.length > 0 && <p>{roomInWords(left)}</p>}
        </section>
      )}
      <Problem>{problem}</Problem>
      {inTrash.length > 0 && (
        <Trash
          things={inTrash}
          whatIs={whatIs}
          onPutBack={putBack}
          onForGood={(things) => act(() => deleteForGood(things))}
        />
      )}
    </>
  )
}
