import type { ReactNode } from 'react'
import type { Command } from './command.ts'
import type { Mode } from './editor.ts'
import { Icon, type IconName } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import {
  commandById,
  isOffered,
  keysText,
  offeredWhen,
  whereOf,
} from './lookup.ts'
import { useHasKeyboard } from './pointer.ts'
import { getSettings } from './settings.ts'
import { useEditor } from './store.ts'

// Runs a command, with the answer of one that asks.
export type Run = (command: Command, answer?: string) => void

// What a tool says of itself: what it does, its key, and where it works when
// that is not here. It is read as a bar is drawn, which is anew when a setting
// is changed.
export function hint(command: Command, isHere = true): string {
  const keys = keysText(command, getSettings().arrows)
  const named = keys ? `${command.title} (${keys})` : command.title
  return isHere ? named : `${named}, ${offeredWhen(command)}`
}

// A button that runs one command. It takes its hint and its key from the
// command, so the bar and Find never disagree. Where the mode
// does not offer the command the button keeps its place and is dimmed, and
// a press says where it works.
export function Tool(props: ToolLook & { id: string }) {
  return <CommandTool {...props} command={commandById(props.id)} />
}

type ToolLook = {
  run: Run
  icon?: IconName
  // A character of the music font to show. A note stands on its line of
  // text; an accidental or a rest is centred on it, a hairpin or the pedal's
  // mark is low over it, and a dot or a tuplet's number is small beside a
  // note, so it is drawn larger.
  glyph?: string
  glyphKind?: 'centred' | 'small'
  // Words on the button, which are then its name unless `label` names it.
  text?: string
  // What stands before the words, where that is drawn elsewhere.
  sign?: ReactNode
  // A symbol on the button, which is named by its command or by `label`.
  symbol?: string
  label?: string
  pressed?: boolean
  // For a tool that opens something: whether that is open.
  opened?: boolean
  disabled?: boolean
  // For the one button of a bar that ends what is being done.
  isMain?: boolean
  // The mode that its `run` goes to before anything else, so that it does there
  // what it does in that mode.
  goesTo?: Mode['name']
  // Why the command does nothing now, though the mode offers it, where the
  // command does not say so itself. The button is dimmed.
  idle?: string
}

// Whether a command is offered where the editor is, or would be in another mode,
// and what its button says of itself, with why it does nothing now where it does.
function useSaid(
  command: Command,
  { goesTo, idle }: Pick<ToolLook, 'goesTo' | 'idle'> = {},
) {
  const isOfferedHere = useEditor((editor) => {
    const where = whereOf(editor)
    return isOffered(command, goesTo ? { ...where, mode: goesTo } : where)
  })
  const idleNow = useEditor((editor) => command.idle?.(editor))
  const why = isOfferedHere ? (idle ?? idleNow) : undefined
  return {
    isOfferedHere,
    does: isOfferedHere && !why,
    says: [hint(command, isOfferedHere), why].filter(Boolean).join('. '),
  }
}

// The same button for a command the table has no name to find it by.
export function CommandTool(props: ToolLook & { command: Command }) {
  const { command } = props
  const { isOfferedHere, does, says } = useSaid(command, props)
  const signClass =
    props.glyph && ['glyph', props.glyphKind].filter(Boolean).join(' ')
  return (
    <button
      className={['tool', signClass, props.isMain && 'primary']
        .filter(Boolean)
        .join(' ')}
      aria-label={props.label ?? (props.text ? undefined : command.title)}
      aria-pressed={props.pressed && isOfferedHere}
      aria-expanded={props.opened}
      aria-disabled={does ? undefined : true}
      disabled={props.disabled}
      aria-description={says}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.glyph}
      {props.symbol}
      {props.sign}
      {props.text && <span>{props.text}</span>}
    </button>
  )
}

// The same as a row of a sheet, with its key at its end for whoever has keys.
export function CommandRow(props: {
  command: Command
  run: Run
  // What it is called there, where that is not its title.
  text?: string
  detail?: string
  // Whether it goes on to where more is done.
  isOnward?: boolean
}) {
  const { command, detail } = props
  const { does, says } = useSaid(command)
  const hasKeyboard = useHasKeyboard()
  const keys = hasKeyboard && keysText(command, getSettings().arrows)
  return (
    <button
      type="button"
      className="setting"
      aria-disabled={does ? undefined : true}
      aria-description={says}
      onClick={() => props.run(command)}
    >
      <span>{props.text ?? command.title}</span>
      {detail !== undefined && <span className="detail">{detail}</span>}
      {keys && <kbd aria-hidden>{keys}</kbd>}
      {props.isOnward && <Icon name="opensOn" />}
    </button>
  )
}
