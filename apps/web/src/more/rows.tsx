// What the pages of a sheet are made of: a few tiles at the top, and under them
// a row for each thing.

import type { ReactNode } from 'react'
import { Icon } from '../icons.tsx'
import { PictureOfItem, type MenuChoice, type SheetItem } from '../Menu.tsx'
import { useTurning, type Page } from './Sheet.tsx'

// A row that goes on to another page of the sheet, whose name it has, with what
// is chosen there at its end.
export function Onward(props: {
  page: string
  detail?: ReactNode
  // It leaves what the sheet is about, and stands apart.
  isApart?: boolean
}) {
  const { page, detail } = props
  const turn = useTurning()
  return (
    <button
      type="button"
      className={props.isApart ? 'setting apart' : 'setting'}
      data-page={page}
      onClick={() => turn(page)}
    >
      <span>{page}</span>
      {detail !== undefined && <span className="detail">{detail}</span>}
      <Icon name="opensOn" />
    </button>
  )
}

// A few things that are done most, side by side, each its sign over its word.
export function Tiles({ children }: { children: ReactNode }) {
  return <div className="more-tiles">{children}</div>
}

function ItemTile({ item }: { item: SheetItem }) {
  const turn = useTurning()
  const { label, picture } = item
  const onward = 'holds' in item
  return (
    <button
      type="button"
      data-page={onward ? label : undefined}
      onClick={() => (onward ? turn(label) : item.run())}
    >
      {picture !== undefined && <PictureOfItem picture={picture} />}
      <span>{label}</span>
    </button>
  )
}

function ChoiceRow({ item }: { item: MenuChoice }) {
  const { label, picture, isApart = false } = item
  return (
    <button
      type="button"
      className={isApart ? 'setting apart' : 'setting'}
      aria-pressed={item.isOn}
      onClick={item.run}
    >
      {picture !== undefined && <PictureOfItem picture={picture} />}
      <span>{label}</span>
    </button>
  )
}

// What can be done with something, as the same items a menu takes: those marked
// for it are tiles, and each other one is a row.
export function Items({ items }: { items: SheetItem[] }) {
  const tiles = items.filter(({ isTile }) => isTile)
  const rows = items.filter(({ isTile }) => !isTile)
  return (
    <>
      {tiles.length > 0 && (
        <Tiles>
          {tiles.map((item) => (
            <ItemTile key={item.label} item={item} />
          ))}
        </Tiles>
      )}
      {rows.length > 0 && (
        <div className="settings">
          {rows.map((item) =>
            'holds' in item ? (
              <Onward key={item.label} page={item.label} />
            ) : (
              <ChoiceRow key={item.label} item={item} />
            ),
          )}
        </div>
      )}
    </>
  )
}

// The pages that these items go on to, and what some of those have besides, by
// their names.
export function pagesOf(
  items: SheetItem[],
  besides: Record<string, ReactNode> = {},
): Page[] {
  return items.flatMap((item) => {
    if (!('holds' in item)) return []
    const { label, holds } = item
    return {
      name: label,
      holds: (
        <>
          <Items items={holds} />
          {besides[label]}
        </>
      ),
    }
  })
}
