import { useState, type ReactNode } from 'react'
import { deleteScores, type Listed } from './db.ts'
import type { IconName } from './icons.tsx'
import { RowLink, type Face } from './LibraryRow.tsx'
import { Menu, useMenuAtPointer, type MenuItem } from './Menu.tsx'

type Changes = {
  onChanged: () => Promise<void>
  onDeleted: (ids: string[]) => Promise<void>
  // Several are to be chosen, what the row is of first.
  onSelect: () => void
}

export type RowProps = Changes & {
  listed: Listed
  face: Face
  // Whether a place has it as it is here.
  isKept: boolean
}

// What the menu of a row of several scores does with them all, and what is said
// under it of the last thing that was done. `duplicate` stores a copy of each
// and resolves with what takes them back.
export function useActionsOn(
  ids: string[],
  { onChanged, onDeleted, onSelect }: Changes,
  duplicate: () => Promise<() => Promise<void>>,
) {
  const [problem, setProblem] = useState<string>()
  // What takes the copies back that were made last, while they can be.
  const [takeBack, setTakeBack] = useState<() => Promise<void>>()

  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setTakeBack(undefined)
    try {
      await work()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  const duplicating: MenuItem = {
    label: 'Duplicate',
    picture: 'copy',
    run: () =>
      void run(async () => {
        const undo = await duplicate()
        setTakeBack(() => undo)
        await onChanged()
      }),
  }
  const selecting: MenuItem = {
    label: 'Select',
    picture: 'select',
    run: onSelect,
  }
  const deleting: MenuItem = {
    label: 'Delete',
    picture: 'erase',
    isApart: true,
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
      {takeBack && (
        <p className="row-note" role="status">
          Duplicated.{' '}
          <button
            onClick={() =>
              void run(async () => {
                await takeBack()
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
  return { run, duplicating, selecting, deleting, said }
}

// The same for a row of one score. `duplicate` resolves with the copy's id.
export function useRowActions(
  { listed: { id }, ...changes }: RowProps,
  duplicate: (id: string) => Promise<string>,
) {
  return useActionsOn([id], changes, async () => {
    const copy = await duplicate(id)
    return () => deleteScores([copy])
  })
}

// The row of something in the library that is no score of notes, as any
// score's is: a link that opens it, and a menu of what else is done with it
// from here. What was done is said under it.
export function PlainRow(props: {
  face: Face
  sign: IconName
  facts: (string | undefined)[]
  // Whether a place has it as it is here.
  isKept?: boolean | undefined
  items: MenuItem[]
  // The menu was opened, which some of its items make ready for.
  onOpen?: () => void
  children: ReactNode
}) {
  const { face, sign, facts, isKept, items } = props
  const atPointer = useMenuAtPointer()
  return (
    <li onContextMenu={atPointer.onContextMenu}>
      <RowLink face={face} sign={sign} facts={facts} isKept={isKept} />
      <Menu
        ref={atPointer.menu}
        label={`More for ${face.name}`}
        items={items}
        onOpen={() => props.onOpen?.()}
      />
      {props.children}
    </li>
  )
}
