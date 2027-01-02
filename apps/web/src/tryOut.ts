// What a command would do where the editor is, found by doing it to a copy: the
// words that say it, and the score as it would be.

import type { Deed } from './choices.ts'
import type { Editor } from './editor.ts'
import { isOffered, refuseUnoffered, whereOf } from './lookup.ts'

export type Tried = {
  // What it would do, or why it does nothing.
  says: string
  isDone: boolean
  // The command to offer in place of one that is not for this mode.
  offer?: string | undefined
  editor: Editor
}

const ALREADY = 'That is how it is already.'

function isSame(a: Editor, b: Editor): boolean {
  const said: (keyof Editor)[] = ['notice', 'offer']
  const fields = Object.keys({ ...a, ...b }) as (keyof Editor)[]
  return fields.every((field) => said.includes(field) || a[field] === b[field])
}

function saysOf({ title, command, answer }: Deed): string {
  return command.ask && answer === '' ? (command.unanswered ?? title) : title
}

export function tryOut(deed: Deed, editor: Editor): Tried {
  const { command, answer } = deed
  if (!isOffered(command, { ...whereOf(editor), chordKeys: 'staff' })) {
    const { notice = '', offer } = refuseUnoffered(command, editor)
    return { says: notice, isDone: false, offer, editor }
  }
  const says = saysOf(deed)
  if (!command.edit) return { says, isDone: true, editor }
  const tried = command.edit({ ...editor, notice: undefined }, answer)
  const isDone = !isSame(tried, editor)
  return {
    says: isDone ? says : (tried.notice ?? ALREADY),
    isDone,
    offer: isDone ? undefined : tried.offer,
    editor: tried,
  }
}
