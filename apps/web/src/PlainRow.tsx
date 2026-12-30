import { useState, type ReactNode } from 'react'
import { deleteScore, type Listed } from './db.ts'
import { Menu, type MenuItem } from './Menu.tsx'

export type RowProps = {
  listed: Listed
  // How it stands with a place: whether one is used, and whether that has it as
  // it is here.
  hasPlace: boolean
  isKept: boolean
  onChanged: () => Promise<void>
  onDeleted: () => Promise<void>
}

// What the menu of such a row does, and what is said under it of the last thing
// that was done. `duplicate` stores a copy and resolves with its id.
export function useRowActions(
  { listed: { id }, onChanged, onDeleted }: RowProps,
  duplicate: (id: string) => Promise<string>,
) {
  const [problem, setProblem] = useState<string>()
  // The copy last made, while it can still be taken back.
  const [copy, setCopy] = useState<string>()

  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setCopy(undefined)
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
        setCopy(await duplicate(id))
        await onChanged()
      }),
  }
  const deleting: MenuItem = {
    label: 'Delete',
    run: () =>
      void run(async () => {
        await deleteScore(id)
        await onDeleted()
      }),
  }
  const said = (
    <>
      {problem && (
        <p className="row-note problem" role="alert">
          {problem}
        </p>
      )}
      {copy && (
        <p className="row-note" role="status">
          Duplicated.{' '}
          <button
            onClick={() =>
              void run(async () => {
                await deleteScore(copy)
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

// The row of something in the library that is no score of notes, as any
// score's is: a link that opens it, and a menu of what else is done with it
// from here. What was done is said under it.
export function PlainRow(props: {
  listed: Listed
  // What it is, before when it was last changed.
  kind: string
  // How it stands with a place, after that.
  standing?: ReactNode
  items: MenuItem[]
  // The menu was opened, which some of its items make ready for.
  onOpen?: () => void
  children: ReactNode
}) {
  const { id, title, updated } = props.listed
  return (
    <li>
      <a
        href={`#/score/${encodeURIComponent(id)}`}
        // The second click of a double click on a menu's item falls on the
        // row the menu was over.
        onClick={(event) => {
          if (event.detail > 1) event.preventDefault()
        }}
      >
        <span className="title">{title}</span>
        <span className="detail">
          {props.kind}
          {' · '}
          {new Date(updated).toLocaleDateString()}
          {props.standing}
        </span>
      </a>
      <Menu
        label={`More for ${title}`}
        items={props.items}
        onOpen={() => props.onOpen?.()}
      />
      {props.children}
    </li>
  )
}
