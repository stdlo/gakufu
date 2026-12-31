import { Icon } from './icons.tsx'
import { chooseSetting, useSettings, type Settings } from './settings.ts'

const ORDERS: [Settings['libraryOrder'], string][] = [
  ['opened', 'Last opened'],
  ['added', 'Last added'],
  ['name', 'A to Z'],
]

// Chooses the order of the library, which this device keeps.
export function OrderSelect() {
  const { libraryOrder } = useSettings()
  return (
    <span className="pick">
      <select
        className="button"
        aria-label="Order"
        value={libraryOrder}
        onChange={(event) => {
          const chosen = ORDERS.find(([order]) => order === event.target.value)
          if (chosen) chooseSetting('libraryOrder', chosen[0])
        }}
      >
        {ORDERS.map(([order, name]) => (
          <option key={order} value={order}>
            {name}
          </option>
        ))}
      </select>
      <Icon name="unfold" />
    </span>
  )
}
