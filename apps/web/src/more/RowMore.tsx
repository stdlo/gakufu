import { useId, useImperativeHandle, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { found } from '../finding.ts'
import { Icon } from '../icons.tsx'
import {
  MenuAt,
  type MenuAtPoint,
  type MenuChoice,
  type MenuPoint,
  type SheetItem,
} from '../Menu.tsx'
import { openFrom } from '../Popover.tsx'
import { Finder } from './Finder.tsx'
import { Items, pagesOf } from './rows.tsx'
import { Sheet } from './Sheet.tsx'

// Everything that the items do, to be found by name, each of a page's with what
// the page is called.
function listedOf(items: SheetItem[]) {
  return items.flatMap((item) => {
    if (!('holds' in item)) return { title: item.label, item }
    const group = item.label.replace('…', '')
    return item.holds.map((held) => ({
      title: held.label,
      words: group,
      notes: [group],
      item: held,
    }))
  })
}

// ••• on a row of the library: the sheet about what the row is of. A right click
// on the row, which `ref` is told of, has the same items as a menu at the pointer.
// The sheet is made as it opens, since a library has many rows.
export function RowMore(props: {
  name: string
  items: SheetItem[]
  // It is about to open, which some of its items make ready for.
  onOpen?: (() => void) | undefined
  ref?: Ref<MenuAtPoint>
}) {
  const { name, items } = props
  const id = useId()
  const [isSheet, setSheet] = useState(false)
  const [at, setAt] = useState<MenuPoint>()
  useImperativeHandle(props.ref, () => ({
    openAt(point) {
      props.onOpen?.()
      setAt(point)
    },
  }))

  const closing = (choice: MenuChoice): MenuChoice => ({
    ...choice,
    run: () => {
      document.getElementById(id)?.hidePopover()
      choice.run()
    },
  })
  const inSheet = items.map((item): SheetItem =>
    'holds' in item
      ? { ...item, holds: item.holds.map(closing) }
      : closing(item),
  )
  return (
    <>
      <button
        type="button"
        className="row-more"
        aria-label={`More for ${name}`}
        aria-haspopup="dialog"
        onClick={({ currentTarget }) => {
          props.onOpen?.()
          flushSync(() => setSheet(true))
          openFrom(id, currentTarget)
        }}
      >
        <Icon name="more" />
      </button>
      {isSheet && (
        <Sheet
          id={id}
          title={name}
          pages={pagesOf(inSheet)}
          onClose={() => setSheet(false)}
        >
          <Finder
            find={(text) =>
              found(listedOf(inSheet), text).map((thing) => ({
                thing,
                row: thing,
              }))
            }
            onRun={({ item }) => item.run()}
          >
            <Items items={inSheet} />
          </Finder>
        </Sheet>
      )}
      {at && (
        <MenuAt
          label={`More for ${name}`}
          items={items}
          at={at}
          onClose={() => setAt(undefined)}
        />
      )}
    </>
  )
}
