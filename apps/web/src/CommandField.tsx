import type { ReactNode } from 'react'
import type { Command } from './command.ts'
import { isOffered, whereOf } from './lookup.ts'
import { getEditor, useEditor } from './store.ts'
import { hint, type Run } from './Tool.tsx'
import { TypedField } from './TypedField.tsx'
import { TypedInPlace } from './TypedInPlace.tsx'

// What a field for what a command sets is called, holds, and does.
function useField(command: Command, run: Run) {
  const { answered, ask, isLong, name, title } = command
  const value = useEditor((editor) => answered?.(editor) ?? '')
  const isHere = useEditor((editor) => isOffered(command, whereOf(editor)))
  return {
    label: name ?? title,
    value,
    isLong,
    says: isHere ? ask : hint(command, isHere),
    onTyped: (typed: string) => {
      const { score } = getEditor()
      run(command, typed)
      const now = getEditor()
      return now.score !== score || now.notice === undefined
    },
    refuse: isHere ? undefined : () => run(command),
  }
}

// What a command sets, as a field.
export function CommandField(props: { command: Command; run: Run }) {
  return <TypedField {...useField(props.command, props.run)} />
}

// The same where it stands on the page, while the score is changed.
export function CommandInPlace(props: {
  command: Command
  run: Run
  children: ReactNode
}) {
  const field = useField(props.command, props.run)
  const isChanged = useEditor(({ mode }) => mode.name !== 'view')
  if (!isChanged) return props.children
  return <TypedInPlace {...field}>{props.children}</TypedInPlace>
}
