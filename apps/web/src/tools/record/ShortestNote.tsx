import { TAKE_GRIDS, type TakeGrid } from '@gakufu/core'
import type { Work } from './useWork.ts'

const SHORTEST: Record<TakeGrid, string> = {
  eighth: 'Eighths',
  sixteenth: 'Sixteenths',
  triplet: 'Triplets',
}

// The shortest note that a take is written with.
export function ShortestNote({ work }: { work: Work }) {
  return (
    <label className="field">
      <span>Shortest note</span>
      <select
        value={work.worked.grid}
        onChange={({ target }) => {
          const chosen = TAKE_GRIDS[target.selectedIndex]
          if (chosen) work.change({ grid: chosen })
        }}
      >
        {TAKE_GRIDS.map((choice) => (
          <option key={choice} value={choice}>
            {SHORTEST[choice]}
          </option>
        ))}
      </select>
    </label>
  )
}
