import { changed, redone, undone, type TakeNote } from '@gakufu/tools'
import { useEffect, useRef, useState } from 'react'
import type { Revise } from './openTake.ts'
import type { OpenTake } from './steps.ts'
import { keepTake, type Worked } from './takes.ts'

const NOT_KEPT = 'Not kept: this device has no room for more.'
const NONE: ReadonlySet<number> = new Set()

export type Work = {
  worked: Worked
  selected: ReadonlySet<number>
  // The notes that are selected, in their order.
  chosen: TakeNote[]
  problem: string | undefined
  canUndo: boolean
  canRedo: boolean
  select: (ids: ReadonlySet<number>) => void
  change: (change: Partial<Worked>, ids?: ReadonlySet<number>) => void
  replace: (worked: Worked) => void
  undo: () => void
  redo: () => void
}

// What is done to a take, which undo goes back over. Each step is kept on the
// device as it is made.
export function useWork(
  { take, history, lost }: OpenTake,
  revise: Revise,
): Work {
  const [selected, setSelected] = useState(NONE)
  const [problem, setProblem] = useState<string>()
  const worked = history.now
  // The last that was asked to be kept, and whether something is on its way to
  // the device: what is changed meanwhile goes as one.
  const keeping = useRef({ kept: take.worked, isBusy: false })
  const latest = useRef(worked)

  useEffect(() => {
    latest.current = worked
    const queue = keeping.current
    const keep = async () => {
      if (queue.isBusy) return
      queue.isBusy = true
      try {
        while (!lost.aborted && queue.kept !== latest.current) {
          const now = latest.current
          await keepTake({ ...take, worked: now })
          queue.kept = now
        }
        setProblem(undefined)
      } catch {
        setProblem(NOT_KEPT)
      }
      queue.isBusy = false
    }
    void keep()
  }, [take, lost, worked])

  const chosen = worked.notes.filter(({ id }) => selected.has(id))
  return {
    worked,
    selected,
    chosen,
    problem,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    select: setSelected,
    change: (change, ids) => {
      revise((now) => changed(now, { ...now.now, ...change }))
      if (ids) setSelected(ids)
    },
    replace: (next) => revise((now) => changed(now, next)),
    undo: () => revise(undone),
    redo: () => revise(redone),
  }
}
