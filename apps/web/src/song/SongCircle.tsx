import { CircleMenu } from '../circle/CircleMenu.tsx'
import type { Opened } from '../circle/circles.ts'
import type { Point } from '../circle/ring.ts'
import { SignOf } from '../circle/SignOf.tsx'
import { MenuAt } from '../Menu.tsx'
import type { SongChoice } from './songChoices.ts'
import { wholeLine, type Picked } from './usePicking.ts'
import '../circle/circle.css'

// The circle of a chord or a line of a song, or at a right click the menu of the
// same choices. The middle of a chord's takes its line, and that of the line the
// chord again.
export function SongCircle(props: {
  held: Opened
  picked: Picked
  // The chord as the sheet names it.
  chordName: string | undefined
  isReading: boolean
  choices: SongChoice[]
  onChoose: (choice: SongChoice, stays: boolean, button?: HTMLElement) => void
  onTake: (picked: Picked, middle: Point) => void
  onClose: () => void
}) {
  const { held, picked, chordName, choices, onChoose, onClose } = props
  const { wasOn, ...line } = picked
  const isChord = picked.chord !== undefined
  const label = `What to do with the ${isChord ? 'chord' : 'line'}`
  if (held.place === 'pointer') {
    return (
      <MenuAt
        label={label}
        items={choices.map((choice) => ({
          label: choice.word,
          picture: <SignOf sign={choice.sign} />,
          isApart: choice.isApart === true,
          run: () => onChoose(choice, false),
        }))}
        at={held.at}
        onClose={onClose}
      />
    )
  }
  const takes = isChord
    ? { next: 'line', what: wholeLine(picked) }
    : wasOn !== undefined && { next: 'chord', what: { ...line, chord: wasOn } }
  return (
    <CircleMenu
      held={held}
      isReading={props.isReading}
      label={label}
      choices={choices}
      chosen={{ name: chordName ?? 'Line', ...(takes && { next: takes.next }) }}
      onChoose={onChoose}
      onTake={(middle) => takes && props.onTake(takes.what, middle)}
      onClose={onClose}
    />
  )
}
