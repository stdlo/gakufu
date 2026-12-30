import type { Command } from './command.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  commandById,
  isOffered,
  keysText,
  offeredWhen,
  whereOf,
} from './lookup.ts'
import { pressedBy } from './pointer.ts'
import { getSettings } from './settings.ts'
import { useEditor } from './store.ts'

// Runs a command, with the answer of one that asks.
export type Run = (command: Command, answer?: string) => void

// A tool's tooltip: what it does, its key, and where it works when that is
// not here. It is read as a bar is drawn, which is anew when a setting is
// changed.
export function hint(command: Command, isHere = true): string {
  const keys = keysText(command, getSettings().arrows)
  const named = keys ? `${command.title} (${keys})` : command.title
  return isHere ? named : `${named}, ${offeredWhen(command)}`
}

// Keeps a click from leaving the focus on a bar's button, where the next
// Space, meant to play, would press the button again. The button is
// still reached and pressed from the keyboard.
export function keepFocus(event: React.PointerEvent): void {
  event.preventDefault()
}

// A button that runs one command. It takes its hint and its key from the
// command, so the bar and the command list never disagree. Where the mode
// does not offer the command the button keeps its place and is dimmed, and
// a press says where it works.
export function Tool(props: ToolLook & { id: string }) {
  return <CommandTool {...props} command={commandById(props.id)} />
}

// What a command's button says: to a finger, its word there.
export function buttonWord(command: Command): string {
  const word = pressedBy() === 'touch' ? command.byTouch : undefined
  return word ?? command.name ?? command.title
}

type ToolLook = {
  run: Run
  icon?: IconName
  // A character of the music font to show. A note stands on its line of
  // text; an accidental or a rest is centred on it, a hairpin or the pedal's
  // mark is low over it, and a dot or a tuplet's number is small beside a
  // note, so it is drawn larger.
  glyph?: string
  glyphKind?: 'centred' | 'low' | 'small'
  // Words on the button, which are then its name unless `label` names it.
  text?: string
  // A symbol on the button, which is named by its command or by `label`.
  symbol?: string
  label?: string
  pressed?: boolean
  // For a tool that opens something: whether that is open.
  opened?: boolean
  disabled?: boolean
  // For the one button of a bar that ends what is being done.
  isMain?: boolean
  // Why the command does nothing now, though the mode offers it. The button is
  // dimmed, and the command says the same when it is pressed.
  idle?: string
}

// The same button for a command the table has no name to find it by.
export function CommandTool(props: ToolLook & { command: Command }) {
  const { command } = props
  const offered = useEditor((editor) => isOffered(command, whereOf(editor)))
  const why = offered ? props.idle : undefined
  return (
    <button
      className={[
        'tool',
        props.glyph && 'glyph',
        props.glyphKind,
        props.isMain && 'primary',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={props.label ?? (props.text ? undefined : command.title)}
      aria-pressed={props.pressed && offered}
      aria-expanded={props.opened}
      aria-disabled={offered && !why ? undefined : true}
      disabled={props.disabled}
      title={[hint(command, offered), why].filter(Boolean).join('. ')}
      onPointerDown={keepFocus}
      onClick={() => props.run(command)}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.glyph}
      {props.symbol}
      {props.text && <span>{props.text}</span>}
    </button>
  )
}
