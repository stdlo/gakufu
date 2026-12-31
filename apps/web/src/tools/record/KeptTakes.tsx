import { useEffect, useState } from 'react'
import { Icon } from '../../icons.tsx'
import { holdTake } from './heldTake.ts'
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

// The takes kept on this device, the newest first. One that is deleted can be
// put back until the list is opened again.
export function KeptTakes(props: {
  onOpen: (take: Take) => void
  onDelete: (id: string) => void
}) {
  const [takes, setTakes] = useState<Take[]>([])

  useEffect(() => {
    let isGone = false
    async function list() {
      const kept = await keptTakes()
      const deleted = kept.filter(({ isDeleted }) => isDeleted)
      if (deleted.length > 0) await deleteForGood(deleted.map(({ id }) => id))
      if (!isGone) setTakes(kept.filter(({ isDeleted }) => !isDeleted))
    }
    // A browser that keeps nothing for a site has no takes to list.
    list().catch(() => undefined)
    return () => {
      isGone = true
    }
  }, [])

  // One that is deleted is closed wherever it is open.
  async function mark({ id }: Take, isDeleted: boolean) {
    if (isDeleted) props.onDelete(id)
    const held = await holdTake(id, true)
    const marked = await changeTake(id, { isDeleted })
    await held?.letGo()
    setTakes((all) => all.map((one) => (one.id === id ? marked : one)))
  }

  const left = takes.filter(({ isDeleted }) => !isDeleted)
  if (takes.length === 0) return null
  return (
    <section className="kept-takes" aria-label="Kept takes">
      <ul>
        {takes.map((take) => {
          const { id, made, seconds, worked, isDeleted } = take
          const title = worked.title || 'Untitled'
          return (
            <li key={id}>
              {isDeleted ? (
                <>
                  <span className="detail">Deleted</span>
                  <button onClick={() => void mark(take, false)}>Undo</button>
                </>
              ) : (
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
                    onClick={() => void mark(take, true)}
                  >
                    <Icon name="erase" />
                  </button>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {left.length > 0 && <p>{roomInWords(left)}</p>}
    </section>
  )
}
