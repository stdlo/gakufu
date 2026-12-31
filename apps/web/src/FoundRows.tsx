import { isQuestion, isTypedTold, type Choice } from './choices.ts'
import { keyName } from './keyNames.ts'
import { isOffered, keysNow, offeredWhen, type Where } from './lookup.ts'
import { PictureOf } from './PictureOf.tsx'
import type { Picture } from './pictures.ts'

// What a list says of each thing found: its picture and its name, when it can
// be done, its keys, and what is typed for it.
export type Row = {
  title: string
  picture?: Picture | undefined
  notes?: string[]
  keys?: string[]
  typed?: string | undefined
}

// The name of a row, for the box that has the keyboard to say which is chosen.
export function rowId(list: string, index: number): string {
  return `${list}-${index}`
}

// What the box that has the keyboard says of the list it is typed for.
export function listing(list: string, chosen: number) {
  return {
    role: 'combobox',
    'aria-expanded': true,
    'aria-controls': list,
    'aria-autocomplete': 'list',
    'aria-activedescendant': chosen === -1 ? undefined : rowId(list, chosen),
  } as const
}

export function scrolledTo(isChosen: boolean) {
  return (element: HTMLElement | null) => {
    if (isChosen) element?.scrollIntoView({ block: 'nearest' })
  }
}

// What was found by typing, the best first, with the one that Enter runs
// marked. The keyboard stays in the box that is typed in.
export function FoundRows(props: {
  id: string
  name: string
  rows: Row[]
  chosen: number
  onChoose: (index: number) => void
}) {
  const { id, rows, chosen, onChoose } = props
  const hasPictures = rows.some(({ picture }) => picture)
  return (
    <ul id={id} className="found" role="listbox" aria-label={props.name}>
      {rows.map(({ title, picture, notes, keys = [], typed }, index) => (
        <li
          key={`${title} ${keys.join()}`}
          id={rowId(id, index)}
          role="option"
          aria-selected={index === chosen}
          ref={scrolledTo(index === chosen)}
          onClick={() => onChoose(index)}
        >
          {hasPictures && (
            <span className="pictured">
              {picture && <PictureOf picture={picture} />}
            </span>
          )}
          <span className="title">{title}</span>
          {notes?.map((note) => (
            <small key={note}>{note}</small>
          ))}
          {keys.length > 0 && (
            <kbd>{keys.map((key) => keyName(key)).join(' or ')}</kbd>
          )}
          {typed && <code>:{typed}</code>}
        </li>
      ))}
    </ul>
  )
}

// A choice as a row says it. What is typed for it is for whoever has a keyboard.
export function rowOf(choice: Choice, where: Where, hasKeyboard: boolean): Row {
  const { title, picture, typed, command, meaning } = choice
  const isAnswer = !isQuestion(choice) && choice.answer !== ''
  const first = command ?? (isQuestion(choice) && choice.answers[0]?.command)
  const when =
    first && !isOffered(first, where) ? offeredWhen(first) : undefined
  // A key that does something else here is no way to it from here.
  const hasKey = !command?.toolIn || command.toolIn === where.mode
  const isTold = !command || isTypedTold(command)
  return {
    title,
    picture,
    notes: [meaning ?? [], command?.detail?.() ?? [], when ?? []].flat(),
    keys: command && !isAnswer && hasKey ? keysNow(command, where.arrows) : [],
    typed: hasKeyboard && isTold ? typed : undefined,
  }
}
