import { useState, type ReactNode } from 'react'
import { deleteScores, type Listed } from './db.ts'
import { RowLink, type Face } from './LibraryRow.tsx'
import type { IconName } from './icons.tsx'
import { Menu, type MenuItem } from './Menu.tsx'

// Said of what syncing passes over, where the library's scores are synced.
export const ON_THIS_DEVICE = 'On this device only'

type Changes = {
  onChanged: () => Promise<void>
  onDeleted: (ids: string[]) => Promise<void>
}

export type RowProps = Changes & {
  listed: Listed
  face: Face
  // Whether a place keeps the library's other scores, and that is to be said.
  hasPlace: boolean
}

// What the menu of a row of several scores does with them all, and what is said
// under it of the last thing that was done. `duplicate` stores a copy of each
// and resolves with the ids of those.
export function useActionsOn(
  ids: string[],
  { onChanged, onDeleted }: Changes,
  duplicate: () => Promise<string[]>,
) {
  const [problem, setProblem] = useState<string>()
  // The copies last made, while they can still be taken back.
  const [copies, setCopies] = useState<string[]>()

  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setCopies(undefined)
    try {
      await work()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  const duplicating: MenuItem = {
    label: 'Duplicate',
    run: () =>
      void run(async () => {
        setCopies(await duplicate())
        await onChanged()
      }),
  }
  const deleting: MenuItem = {
    label: 'Delete',
    run: () =>
      void run(async () => {
        await deleteScores(ids)
        await onDeleted(ids)
      }),
  }
  const said = (
    <>
      {problem && (
        <p className="row-note problem" role="alert">
          {problem}
        </p>
      )}
      {copies && (
        <p className="row-note" role="status">
          Duplicated.{' '}
          <button
            onClick={() =>
              void run(async () => {
                await deleteScores(copies)
                await onChanged()
              })
            }
          >
            Undo
          </button>
        </p>
      )}
    </>
  )
  return { run, duplicating, deleting, said }
}

// The same for a row of one score. `duplicate` resolves with the copy's id.
export function useRowActions(
  { listed: { id }, ...changes }: RowProps,
  duplicate: (id: string) => Promise<string>,
) {
  return useActionsOn([id], changes, async () => [await duplicate(id)])
}

// The row of something in the library that is no score of notes, as any
// score's is: a link that opens it, and a menu of what else is done with it
// from here. What was done is said under it.
export function RowOnDevice(props: {
  face: Face
  sign: IconName
  hasPlace: boolean
  // What it is.
  kind: string
  items: MenuItem[]
  children: ReactNode
}) {
  const { face, sign, kind, items } = props
  return (
    <li>
      <RowLink
        face={face}
        sign={sign}
        facts={[kind, props.hasPlace && ON_THIS_DEVICE]}
      />
      <Menu
        label={`More for ${face.name}`}
        items={items}
        onOpen={() => undefined}
      />
      {props.children}
    </li>
  )
}
