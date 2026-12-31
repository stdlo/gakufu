import { Icon } from './icons.tsx'
import { Menu } from './Menu.tsx'
import { chooseSetting, useSettings, type Settings } from './settings.ts'

const ORDERS: [Settings['libraryOrder'], string][] = [
  ['opened', 'Last opened'],
  ['added', 'Last added'],
  ['name', 'A to Z'],
]

// Chooses the order of the library, which this device keeps.
export function OrderMenu() {
  const { libraryOrder } = useSettings()
  const name = ORDERS.find(([order]) => order === libraryOrder)?.[1] ?? ''
  return (
    <Menu
      label={`Order: ${name}`}
      items={ORDERS.map(([order, label]) => ({
        label,
        isChosen: order === libraryOrder,
        run: () => chooseSetting('libraryOrder', order),
      }))}
    >
      {name}
      <Icon name="fold" />
    </Menu>
  )
}
