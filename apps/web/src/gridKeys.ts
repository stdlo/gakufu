// Going with the arrows over things that stand in rows of a page, as many to a
// row as it has room for.

type Placed = { left: number; right: number; top: number; bottom: number }

const middle = ({ left, right }: Placed) => (left + right) / 2

// The one in the row over or under this one that is nearest to straight above
// or below, or nothing past the first row and the last.
export function inNextRow(
  boxes: Placed[],
  at: number,
  way: 1 | -1,
): number | undefined {
  const from = boxes[at]
  if (!from) return undefined
  const beyond = boxes
    .map((box, index) => ({ box, index }))
    .filter(({ box }) =>
      way === 1 ? box.top >= from.bottom : box.bottom <= from.top,
    )
  const edge = Math.min(...beyond.map(({ box }) => way * box.top))
  const [nearest] = beyond
    .filter(({ box }) => way * box.top === edge)
    .toSorted(
      (a, b) =>
        Math.abs(middle(a.box) - middle(from)) -
        Math.abs(middle(b.box) - middle(from)),
    )
  return nearest?.index
}

// Where an arrow goes from one option of a list that is laid out in rows, or
// nothing for any other key. From none it goes to the first.
export function nextInGrid(
  key: string,
  list: string,
  at: number,
): number | undefined {
  const ways: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 }
  if (key === 'ArrowRight') return at + 1
  if (key === 'ArrowLeft') return at - 1
  const way = ways[key]
  if (way === undefined) return undefined
  const options = document
    .getElementById(list)
    ?.querySelectorAll('[role=option]')
  const boxes = [...(options ?? [])].map((one) => one.getBoundingClientRect())
  return at === -1 ? 0 : (inNextRow(boxes, at, way) ?? at)
}
