import type { ReactNode } from 'react'
import { Icon, type IconName } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'

// The one bar that a finger has at the foot of every screen: a row of signs, each
// with its word under it, and at the right end the button that is filled.
export function FootBar(props: { label: string; children: ReactNode }) {
  return (
    <div className="cells" role="toolbar" aria-label={props.label}>
      {props.children}
    </div>
  )
}

// A button of it that no command of the score has.
export function FootButton(props: {
  icon: IconName
  word: string
  // The one that is filled.
  isMain?: boolean
  isPressed?: boolean
  isDisabled?: boolean
  // What its word leaves out.
  says?: string
  onPress: (button: Element) => void
}) {
  return (
    <button
      className={props.isMain ? 'tool primary' : 'tool'}
      aria-pressed={props.isPressed}
      aria-description={props.says}
      disabled={props.isDisabled}
      onPointerDown={keepFocus}
      onClick={({ currentTarget }) => props.onPress(currentTarget)}
    >
      <Icon name={props.icon} />
      <span>{props.word}</span>
    </button>
  )
}
