import type { Command } from './command.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  commandById,
  isOffered,
  keysText,
  offeredWhen,
  whereOf,
} from './lookup.ts'
import { useEditor } from './store.ts'

// The music font's quarter rest.
export const REST = '\uE4E5'

export type Run = (command: Command) => void

// A tool's tooltip: what it does, its key, and where it works when that is
// not here.
export function hint(command: Command, isHere = true): string {
  const keys = keysText(command)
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
export function Tool(props: {
  id: string
  run: Run
  icon?: IconName
  // A character of the music font to show. A note stands on its line of
  // text; an accidental or a rest is centred on it, a hairpin or the pedal's
  // mark is low over it, and a dot or a tuplet's number is small beside a
  // note, so it is drawn larger.
  glyph?: string
  glyphKind?: 'centred' | 'low' | 'small'
  // Words on the button, which are then its name.
  text?: string
  // A symbol on the button, which is named by its command or by `label`.
  symbol?: string
  label?: string
  pressed?: boolean
  // For a tool that opens something: whether that is open.
  opened?: boolean
  disabled?: boolean
}) {
  const command = commandById(props.id)
  const offered = useEditor((editor) => isOffered(command, whereOf(editor)))
  return (
    <button
      className={['tool', props.glyph && 'glyph', props.glyphKind]
        .filter(Boolean)
        .join(' ')}
      aria-label={props.text ? undefined : (props.label ?? command.title)}
      aria-pressed={props.pressed && offered}
      aria-expanded={props.opened}
      aria-disabled={offered ? undefined : true}
      disabled={props.disabled}
      title={hint(command, offered)}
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
