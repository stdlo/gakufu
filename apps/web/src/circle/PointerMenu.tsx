import { keyName } from '../keyNames.ts'
import { commandById, keysOf } from '../lookup.ts'
import { MenuAt, type MenuChoice, type MenuItem } from '../Menu.tsx'
import { nameOf, type Choice, type Held } from './circles.ts'
import type { Way } from './ring.ts'
import { SignOf } from './SignOf.tsx'

// The places of a circle in the order its lines have them: what goes up and
// what goes down stand together, what takes away is next to last, and “More” is
// last.
const WAYS: Way[] = ['n', 's', 'ne', 'e', 'se', 'w', 'nw', 'sw']

function lineOf(choice: Choice, choose: (choice: Choice) => void): MenuChoice {
  const isMore = !choice.command
  const command = choice.command ?? commandById('find')
  const key = isMore ? command.alsoKey : keysOf(command)[0]
  return {
    label: isMore ? 'More…' : nameOf(choice),
    picture: isMore ? 'search' : <SignOf sign={choice.sign} />,
    keys: key && keyName(key),
    isOn: choice.isOn,
    isApart: isMore || (choice.way === 'nw' && choice.takesAway !== undefined),
    run: () => choose(choice),
  }
}

// The choices of a circle as the lines of a menu, for a pointer: the same ones,
// each with its sign, its name, and its key. The choices of a choice are lines
// that take the menu's place, in the circle's own order, and “More” is the
// search of every command.
function linesOf(
  choices: Choice[],
  choose: (choice: Choice) => void,
): MenuItem[] {
  return choices
    .toSorted((a, b) => WAYS.indexOf(a.way) - WAYS.indexOf(b.way))
    .map((choice) =>
      choice.ring
        ? {
            label: nameOf(choice),
            picture: <SignOf sign={choice.sign} />,
            holds: choice.ring.map((one) => lineOf(one, choose)),
          }
        : lineOf(choice, choose),
    )
}

// The menu at the pointer of a right click on what has a circle.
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
