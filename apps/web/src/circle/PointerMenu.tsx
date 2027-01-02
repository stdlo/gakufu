import { keyName } from '../keyNames.ts'
import { commandById, keysOf } from '../lookup.ts'
import { MenuAt, type MenuChoice, type MenuItem } from '../Menu.tsx'
import type { Choice, Held } from './circles.ts'
import { SignOf } from './SignOf.tsx'

function lineOf(choice: Choice, choose: (choice: Choice) => void): MenuChoice {
  const isMore = !choice.command
  const command = choice.command ?? commandById('find')
  const key = isMore ? command.alsoKey : keysOf(command)[0]
  return {
    label: isMore ? 'More…' : choice.word,
    picture: isMore ? 'search' : <SignOf sign={choice.sign} />,
    keys: key && keyName(key),
    isOn: choice.isOn,
    idle: choice.idle,
    isApart: choice.isApart === true,
    run: () => choose(choice),
  }
}

// The choices as the lines of a menu, for a pointer, each with its sign, its name,
// and its key. Those of a choice are lines that take the menu's place, and “More”
// is the search of every command.
function linesOf(
  choices: Choice[],
  choose: (choice: Choice) => void,
): MenuItem[] {
  return choices.map((choice) =>
    choice.holds
      ? {
          label: choice.word,
          picture: <SignOf sign={choice.sign} />,
          holds: choice.holds.map((one) => lineOf(one, choose)),
        }
      : lineOf(choice, choose),
  )
}

// The menu at the pointer of a right click on the score.
export function PointerMenu(props: {
  held: Held
  label: string
  choices: Choice[]
  onChoose: (choice: Choice) => void
  onClose: () => void
}) {
  return (
    <MenuAt
      label={props.label}
      items={linesOf(props.choices, props.onChoose)}
      at={props.held.at}
      onClose={props.onClose}
    />
  )
}
